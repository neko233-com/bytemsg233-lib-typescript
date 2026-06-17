import test from "node:test";
import assert from "node:assert/strict";

import {
  ByteMsgPool,
  ByteMsgReader,
  ByteMsgWriter,
  WIRE_TYPE,
  assertProtocolCompatible,
  createEnumCodec,
  decodeProtocolHello,
  decodeVarint,
  encodeFieldHeader,
  encodeProtocolHello,
  encodeVarint,
  zigzagDecode,
  zigzagEncode
} from "../src/index.js";

test("varint roundtrip", () => {
  const encoded = encodeVarint(300);
  assert.deepEqual(Array.from(encoded), [0xac, 0x02]);

  const decoded = decodeVarint(encoded);
  assert.equal(decoded.value, 300n);
  assert.equal(decoded.offset, 2);
});

test("zigzag roundtrip", () => {
  const encoded = zigzagEncode(-5);
  assert.equal(encoded, 9n);
  assert.equal(zigzagDecode(encoded), -5n);
});

test("field header helper", () => {
  const encoded = encodeFieldHeader(2, WIRE_TYPE.LENGTH_DELIMITED);
  assert.deepEqual(Array.from(encoded), [0x12]);
});

test("writer and reader message flow", () => {
  const writer = new ByteMsgWriter();
  writer.writeFieldHeader(99, WIRE_TYPE.VARINT).writeVarint(9001);
  writer.writeUintField(1, 123);
  writer.writeFieldHeader(100, WIRE_TYPE.LENGTH_DELIMITED).writeString("future");
  writer.writeStringField(2, "Hero");
  writer.writeEnumField(3, 2);
  writer.writeFieldHeader(101, WIRE_TYPE.FIXED32).writeFixed32(0x12345678);
  writer.writeListField(4, ["a", "b"], (nested, value) => nested.writeString(value));
  writer.writeFieldHeader(102, WIRE_TYPE.FIXED64).writeFixed64(0x0102030405060708n);
  writer.writeMapField(5, { hp: "99" }, (nested, key) => nested.writeString(String(key)), (nested, value) => nested.writeString(value));

  const reader = new ByteMsgReader(writer.finish());

  const output = {
    id: 0,
    name: "",
    state: 0,
    tags: [],
    attrs: new Map()
  };

  while (!reader.eof()) {
    const { tag, wireType } = reader.readFieldHeader();
    switch (tag) {
      case 1:
        output.id = reader.readVarintNumber();
        break;
      case 2:
        output.name = reader.readString();
        break;
      case 3:
        output.state = reader.readVarintNumber();
        break;
      case 4:
        output.tags = reader.readList((nested) => nested.readString());
        break;
      case 5:
        output.attrs = reader.readMap((nested) => nested.readString(), (nested) => nested.readString());
        break;
      default:
        reader.skipField(wireType);
        break;
    }
  }

  assert.equal(output.id, 123);
  assert.equal(output.name, "Hero");
  assert.equal(output.state, 2);
  assert.deepEqual(output.tags, ["a", "b"]);
  assert.equal(output.attrs.get("hp"), "99");
});

test("pool resets objects before reuse", () => {
  class Hero {
    constructor() {
      this.id = 0;
      this.tags = [];
    }

    reset() {
      this.id = 0;
      this.tags = [];
    }
  }

  const pool = new ByteMsgPool(() => new Hero());
  const hero = pool.acquire();
  hero.id = 7;
  hero.tags.push("x");
  pool.release(hero);

  const reused = pool.acquire();
  assert.equal(reused.id, 0);
  assert.deepEqual(reused.tags, []);
});

test("enum codec restores enum values ergonomically", () => {
  const HeroState = {
    Idle: 0,
    Moving: 1,
    Dead: 2
  };

  const codec = createEnumCodec(HeroState, { name: "HeroState" });
  assert.equal(codec.fromValue(1), HeroState.Moving);
  assert.equal(codec.isDefined(9), false);
  assert.equal(codec.getName(2), "Dead");
  assert.deepEqual(codec.values(), [0, 1, 2]);
});

test("protocol hello roundtrip", () => {
  const local = { version: 7, fingerprint: 0xabcn, minCompatible: 6 };
  const remote = decodeProtocolHello(encodeProtocolHello(local));
  assert.equal(remote.version, 7n);
  assert.equal(remote.fingerprint, 0xabcn);
  assert.equal(remote.minCompatible, 6n);
  assertProtocolCompatible(local, remote);
});
