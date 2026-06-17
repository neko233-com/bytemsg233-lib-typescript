export const WIRE_TYPE = Object.freeze({
  VARINT: 0,
  FIXED64: 1,
  LENGTH_DELIMITED: 2,
  FIXED32: 5
});

export const BLOCK_KIND = Object.freeze({
  PACKED_VARINT: 1,
  PACKED_ZIGZAG: 2,
  DELTA_VARINT: 3,
  BOOL_BITSET: 4,
  STRING_LIST: 5,
  COLUMN_LIST: 6
});

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function toUnsignedBigInt(value, label = "value") {
  if (typeof value === "bigint") {
    if (value < 0n) throw new RangeError(`${label} must be >= 0.`);
    return value;
  }

  if (!isFiniteNumber(value) || !Number.isInteger(value)) {
    throw new TypeError(`${label} must be an integer number or bigint.`);
  }
  if (value < 0) {
    throw new RangeError(`${label} must be >= 0.`);
  }
  return BigInt(value);
}

function toSignedBigInt(value, label = "value") {
  if (typeof value === "bigint") {
    return value;
  }

  if (!isFiniteNumber(value) || !Number.isInteger(value)) {
    throw new TypeError(`${label} must be an integer number or bigint.`);
  }
  return BigInt(value);
}

function ensureUint8Array(value, label = "value") {
  if (value instanceof Uint8Array) {
    return value;
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  throw new TypeError(`${label} must be Uint8Array or ArrayBuffer.`);
}

function bigIntToSafeNumber(value, label = "value") {
  if (value > MAX_SAFE_BIGINT) {
    throw new RangeError(`${label} exceeds Number.MAX_SAFE_INTEGER; use bigint APIs instead.`);
  }
  return Number(value);
}

function normalizeEntries(input) {
  if (input instanceof Map) {
    return Array.from(input.entries());
  }
  if (Array.isArray(input)) {
    return input;
  }
  if (input && typeof input === "object") {
    return Object.entries(input);
  }
  throw new TypeError("Map field expects a Map, entry array, or plain object.");
}

export function encodeUtf8(value) {
  return textEncoder.encode(value);
}

export function decodeUtf8(value) {
  return textDecoder.decode(ensureUint8Array(value, "value"));
}

export function encodeVarint(value) {
  let current = toUnsignedBigInt(value);
  const bytes = [];

  while (current >= 0x80n) {
    bytes.push(Number((current & 0x7fn) | 0x80n));
    current >>= 7n;
  }
  bytes.push(Number(current));

  return Uint8Array.from(bytes);
}

export function decodeVarint(value, offset = 0) {
  const bytes = ensureUint8Array(value, "value");
  let currentOffset = offset;
  let shift = 0n;
  let result = 0n;

  while (currentOffset < bytes.length) {
    const current = BigInt(bytes[currentOffset]);
    result |= (current & 0x7fn) << shift;
    currentOffset += 1;

    if ((current & 0x80n) === 0n) {
      return { value: result, offset: currentOffset };
    }

    shift += 7n;
  }

  throw new RangeError("Unexpected end of buffer while decoding varint.");
}

export function zigzagEncode(value) {
  const input = toSignedBigInt(value);
  return input >= 0n ? input << 1n : ((-input) << 1n) - 1n;
}

export function zigzagDecode(value) {
  const input = toUnsignedBigInt(value);
  return (input & 1n) === 0n ? input >> 1n : -((input + 1n) >> 1n);
}

export function encodeFieldHeader(tag, wireType) {
  if (!Number.isInteger(tag) || tag <= 0) {
    throw new RangeError("tag must be a positive integer.");
  }
  if (!Number.isInteger(wireType) || wireType < 0) {
    throw new RangeError("wireType must be a non-negative integer.");
  }
  return encodeVarint((BigInt(tag) << 3n) | BigInt(wireType));
}

export function concatBytes(...parts) {
  const normalized = parts.flat().filter(Boolean).map((part) => ensureUint8Array(part, "part"));
  const total = normalized.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);

  let offset = 0;
  for (const part of normalized) {
    output.set(part, offset);
    offset += part.length;
  }

  return output;
}

export function encodeProtocolHello(hello) {
  const writer = new ByteMsgWriter();
  writer.writeVarintField(1, hello?.version ?? 0);
  writer.writeVarintField(2, hello?.fingerprint ?? 0);
  writer.writeVarintField(3, hello?.minCompatible ?? 0);
  return writer.finish();
}

export function decodeProtocolHello(value) {
  const reader = new ByteMsgReader(value);
  const hello = { version: 0n, fingerprint: 0n, minCompatible: 0n };
  while (!reader.eof()) {
    const { tag, wireType } = reader.readFieldHeader();
    switch (tag) {
      case 1:
        hello.version = reader.readVarint();
        break;
      case 2:
        hello.fingerprint = reader.readVarint();
        break;
      case 3:
        hello.minCompatible = reader.readVarint();
        break;
      default:
        reader.skipField(wireType);
        break;
    }
  }
  return hello;
}

export function assertProtocolCompatible(local, remote) {
  const localFingerprint = toUnsignedBigInt(local?.fingerprint ?? 0, "local.fingerprint");
  const remoteFingerprint = toUnsignedBigInt(remote?.fingerprint ?? 0, "remote.fingerprint");
  if (localFingerprint !== 0n && remoteFingerprint !== 0n && localFingerprint !== remoteFingerprint) {
    throw new RangeError("ByteMsg233 protocol fingerprint mismatch.");
  }
  const localVersion = toUnsignedBigInt(local?.version ?? 0, "local.version");
  const remoteVersion = toUnsignedBigInt(remote?.version ?? 0, "remote.version");
  const localMin = toUnsignedBigInt(local?.minCompatible ?? 0, "local.minCompatible");
  const remoteMin = toUnsignedBigInt(remote?.minCompatible ?? 0, "remote.minCompatible");
  if (remoteVersion < localMin || localVersion < remoteMin) {
    throw new RangeError("ByteMsg233 protocol version mismatch.");
  }
}

export class ByteMsgWriter {
  constructor() {
    this.reset();
  }

  reset() {
    this._chunks = [];
    this._length = 0;
    return this;
  }

  get length() {
    return this._length;
  }

  writeRaw(value) {
    const bytes = ensureUint8Array(value, "value");
    if (bytes.length === 0) return this;
    this._chunks.push(bytes);
    this._length += bytes.length;
    return this;
  }

  writeVarint(value) {
    return this.writeRaw(encodeVarint(value));
  }

  writeUint(value) {
    return this.writeVarint(value);
  }

  writeZigZag(value) {
    return this.writeVarint(zigzagEncode(value));
  }

  writeBool(value) {
    return this.writeVarint(value ? 1 : 0);
  }

  writeEnum(value) {
    return this.writeVarint(value);
  }

  writeString(value) {
    const bytes = encodeUtf8(value);
    this.writeVarint(bytes.length);
    return this.writeRaw(bytes);
  }

  writeBytes(value) {
    const bytes = ensureUint8Array(value, "value");
    this.writeVarint(bytes.length);
    return this.writeRaw(bytes);
  }

  writeFixed32(value) {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
      throw new RangeError("fixed32 value must be a uint32.");
    }
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value, true);
    return this.writeRaw(bytes);
  }

  writeFixed64(value) {
    let current = toUnsignedBigInt(value, "fixed64");
    const bytes = new Uint8Array(8);
    for (let index = 0; index < 8; index += 1) {
      bytes[index] = Number(current & 0xffn);
      current >>= 8n;
    }
    if (current !== 0n) {
      throw new RangeError("fixed64 value must fit in 64 bits.");
    }
    return this.writeRaw(bytes);
  }

  writePackedVarints(values) {
    const items = Array.isArray(values) ? values : [];
    this.writeVarint(items.length);
    for (const value of items) {
      this.writeVarint(value);
    }
    return this;
  }

  writeDeltaVarints(values) {
    const items = Array.isArray(values) ? values : [];
    this.writeVarint(items.length);
    if (items.length === 0) return this;
    let previous = toUnsignedBigInt(items[0]);
    this.writeVarint(previous);
    for (let index = 1; index < items.length; index += 1) {
      const current = toUnsignedBigInt(items[index]);
      this.writeZigZag(current - previous);
      previous = current;
    }
    return this;
  }

  writeBoolBitset(values) {
    const items = Array.isArray(values) ? values : [];
    this.writeVarint(items.length);
    let current = 0;
    for (let index = 0; index < items.length; index += 1) {
      if (items[index]) current |= 1 << (index & 7);
      if ((index & 7) === 7) {
        this.writeRaw(Uint8Array.of(current));
        current = 0;
      }
    }
    if ((items.length & 7) !== 0) {
      this.writeRaw(Uint8Array.of(current));
    }
    return this;
  }

  writeStringList(values) {
    const items = Array.isArray(values) ? values : [];
    this.writeVarint(items.length);
    for (const value of items) {
      this.writeString(value);
    }
    return this;
  }

  writeFieldHeader(tag, wireType) {
    return this.writeRaw(encodeFieldHeader(tag, wireType));
  }

  writeVarintField(tag, value) {
    this.writeFieldHeader(tag, WIRE_TYPE.VARINT);
    return this.writeVarint(value);
  }

  writeUintField(tag, value) {
    return this.writeVarintField(tag, value);
  }

  writeZigZagField(tag, value) {
    this.writeFieldHeader(tag, WIRE_TYPE.VARINT);
    return this.writeZigZag(value);
  }

  writeBoolField(tag, value) {
    this.writeFieldHeader(tag, WIRE_TYPE.VARINT);
    return this.writeBool(value);
  }

  writeEnumField(tag, value) {
    this.writeFieldHeader(tag, WIRE_TYPE.VARINT);
    return this.writeEnum(value);
  }

  writeStringField(tag, value) {
    this.writeFieldHeader(tag, WIRE_TYPE.LENGTH_DELIMITED);
    return this.writeString(value);
  }

  writeBytesField(tag, value) {
    this.writeFieldHeader(tag, WIRE_TYPE.LENGTH_DELIMITED);
    return this.writeBytes(value);
  }

  writeMessage(encode) {
    const nested = new ByteMsgWriter();
    encode(nested);
    const bytes = nested.finish();
    this.writeVarint(bytes.length);
    return this.writeRaw(bytes);
  }

  writeMessageField(tag, encode) {
    this.writeFieldHeader(tag, WIRE_TYPE.LENGTH_DELIMITED);
    return this.writeMessage(encode);
  }

  writeListField(tag, values, writeItem) {
    if (!Array.isArray(values) || values.length === 0) {
      return this;
    }

    return this.writeMessageField(tag, (writer) => {
      writer.writeVarint(values.length);
      for (const value of values) {
        writeItem(writer, value);
      }
    });
  }

  writeMapField(tag, values, writeKey, writeValue) {
    const entries = normalizeEntries(values);
    if (entries.length === 0) {
      return this;
    }

    return this.writeMessageField(tag, (writer) => {
      writer.writeVarint(entries.length);
      for (const [key, value] of entries) {
        writeKey(writer, key);
        writeValue(writer, value);
      }
    });
  }

  finish() {
    return concatBytes(this._chunks);
  }
}

export class ByteMsgReader {
  constructor(value) {
    this._bytes = ensureUint8Array(value, "value");
    this._offset = 0;
  }

  get offset() {
    return this._offset;
  }

  get length() {
    return this._bytes.length;
  }

  eof() {
    return this._offset >= this._bytes.length;
  }

  remaining() {
    return this._bytes.length - this._offset;
  }

  readByte() {
    if (this.eof()) {
      throw new RangeError("Unexpected end of buffer.");
    }
    const value = this._bytes[this._offset];
    this._offset += 1;
    return value;
  }

  readVarint() {
    const result = decodeVarint(this._bytes, this._offset);
    this._offset = result.offset;
    return result.value;
  }

  readVarintNumber() {
    return bigIntToSafeNumber(this.readVarint(), "varint");
  }

  readZigZag() {
    return zigzagDecode(this.readVarint());
  }

  readZigZagNumber() {
    return Number(this.readZigZag());
  }

  readBool() {
    return this.readVarint() !== 0n;
  }

  readBytes() {
    return this.readBytesView().slice();
  }

  readBytesView() {
    const length = this.readVarintNumber();
    const end = this._offset + length;
    if (end > this._bytes.length) {
      throw new RangeError("Unexpected end of buffer while reading bytes.");
    }
    const value = this._bytes.subarray(this._offset, end);
    this._offset = end;
    return value;
  }

  readString() {
    return decodeUtf8(this.readBytesView());
  }

  readFixed32() {
    if (this.remaining() < 4) {
      throw new RangeError("Unexpected end of buffer while reading fixed32.");
    }
    const value = new DataView(this._bytes.buffer, this._bytes.byteOffset + this._offset, 4).getUint32(0, true);
    this._offset += 4;
    return value;
  }

  readFixed64() {
    if (this.remaining() < 8) {
      throw new RangeError("Unexpected end of buffer while reading fixed64.");
    }
    let value = 0n;
    for (let index = 0; index < 8; index += 1) {
      value |= BigInt(this._bytes[this._offset + index]) << BigInt(index * 8);
    }
    this._offset += 8;
    return value;
  }

  readPackedVarints() {
    const count = this.readVarintNumber();
    const values = [];
    for (let index = 0; index < count; index += 1) {
      values.push(this.readVarint());
    }
    return values;
  }

  readPackedVarintNumbers() {
    return this.readPackedVarints().map((value) => bigIntToSafeNumber(value, "packed varint"));
  }

  readDeltaVarints() {
    const count = this.readVarintNumber();
    const values = [];
    if (count === 0) return values;
    let current = this.readVarint();
    values.push(current);
    for (let index = 1; index < count; index += 1) {
      current += zigzagDecode(this.readVarint());
      values.push(current);
    }
    return values;
  }

  readDeltaVarintNumbers() {
    return this.readDeltaVarints().map((value) => bigIntToSafeNumber(value, "delta varint"));
  }

  readBoolBitset() {
    const count = this.readVarintNumber();
    const values = new Array(count);
    for (let index = 0; index < count; index += 8) {
      const current = this.readByte();
      const limit = Math.min(8, count - index);
      for (let bit = 0; bit < limit; bit += 1) {
        values[index + bit] = (current & (1 << bit)) !== 0;
      }
    }
    return values;
  }

  readStringList() {
    const count = this.readVarintNumber();
    const values = [];
    for (let index = 0; index < count; index += 1) {
      values.push(this.readString());
    }
    return values;
  }

  readFieldHeader() {
    const raw = this.readVarintNumber();
    return {
      tag: raw >> 3,
      wireType: raw & 0x7
    };
  }

  readSubReader() {
    return new ByteMsgReader(this.readBytes());
  }

  readMessage(readValue) {
    const nested = this.readSubReader();
    return readValue(nested);
  }

  readList(readItem) {
    const nested = this.readSubReader();
    const count = nested.readVarintNumber();
    const values = [];
    for (let index = 0; index < count; index += 1) {
      values.push(readItem(nested, index));
    }
    return values;
  }

  readMap(readKey, readValue) {
    const nested = this.readSubReader();
    const count = nested.readVarintNumber();
    const values = new Map();
    for (let index = 0; index < count; index += 1) {
      values.set(readKey(nested, index), readValue(nested, index));
    }
    return values;
  }

  skipField(wireType) {
    switch (wireType) {
      case WIRE_TYPE.VARINT:
        this.readVarint();
        return this;
      case WIRE_TYPE.FIXED64:
        this.readFixed64();
        return this;
      case WIRE_TYPE.LENGTH_DELIMITED:
        this.readBytesView();
        return this;
      case WIRE_TYPE.FIXED32:
        this.readFixed32();
        return this;
      default:
        throw new RangeError(`Unsupported wire type: ${wireType}`);
    }
  }
}

export class ByteMsgPool {
  constructor(factory) {
    if (typeof factory !== "function") {
      throw new TypeError("ByteMsgPool requires a factory function.");
    }
    this._factory = factory;
    this._items = [];
  }

  acquire(seed) {
    const item = this._items.pop() ?? this._factory();
    if (seed && typeof seed === "object") {
      Object.assign(item, seed);
    }
    return item;
  }

  release(item) {
    if (!item) {
      return;
    }
    if (typeof item.reset === "function") {
      item.reset();
    }
    this._items.push(item);
  }

  size() {
    return this._items.length;
  }
}

export function createEnumCodec(enumLike, options = {}) {
  const name = options.name ?? "Enum";
  const values = new Map();
  const names = new Map();

  for (const [key, rawValue] of Object.entries(enumLike)) {
    if (/^\d+$/.test(key)) {
      continue;
    }
    if (typeof rawValue !== "number" && typeof rawValue !== "bigint") {
      continue;
    }
    const normalized = typeof rawValue === "bigint" ? rawValue : BigInt(rawValue);
    values.set(normalized, rawValue);
    names.set(normalized, key);
  }

  return {
    fromValue(value) {
      const normalized = toSignedBigInt(value, "enum value");
      if (!values.has(normalized)) {
        throw new RangeError(`Unknown ${name} value: ${String(value)}`);
      }
      return values.get(normalized);
    },
    isDefined(value) {
      return values.has(toSignedBigInt(value, "enum value"));
    },
    getName(value) {
      return names.get(toSignedBigInt(value, "enum value"));
    },
    values() {
      return Array.from(values.values());
    }
  };
}
