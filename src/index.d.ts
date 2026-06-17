export declare const WIRE_TYPE: Readonly<{
  VARINT: 0;
  FIXED64: 1;
  LENGTH_DELIMITED: 2;
  FIXED32: 5;
}>;

export declare const BLOCK_KIND: Readonly<{
  PACKED_VARINT: 1;
  PACKED_ZIGZAG: 2;
  DELTA_VARINT: 3;
  BOOL_BITSET: 4;
  STRING_LIST: 5;
  COLUMN_LIST: 6;
}>;

export type ByteMsgInt = number | bigint;
export type ByteMsgBinaryInput = Uint8Array | ArrayBuffer | ArrayBufferView;

export declare function encodeUtf8(value: string): Uint8Array;
export declare function decodeUtf8(value: ByteMsgBinaryInput): string;
export declare function encodeVarint(value: ByteMsgInt): Uint8Array;
export declare function decodeVarint(value: ByteMsgBinaryInput, offset?: number): {
  value: bigint;
  offset: number;
};
export declare function zigzagEncode(value: ByteMsgInt): bigint;
export declare function zigzagDecode(value: ByteMsgInt): bigint;
export declare function encodeFieldHeader(tag: number, wireType: number): Uint8Array;
export declare function concatBytes(...parts: Array<ByteMsgBinaryInput | ByteMsgBinaryInput[] | null | undefined>): Uint8Array;

export interface ByteMsgProtocolHello {
  version: ByteMsgInt;
  fingerprint: ByteMsgInt;
  minCompatible: ByteMsgInt;
}

export declare function encodeProtocolHello(hello: Partial<ByteMsgProtocolHello>): Uint8Array;
export declare function decodeProtocolHello(value: ByteMsgBinaryInput): {
  version: bigint;
  fingerprint: bigint;
  minCompatible: bigint;
};
export declare function assertProtocolCompatible(local: Partial<ByteMsgProtocolHello>, remote: Partial<ByteMsgProtocolHello>): void;

export declare class ByteMsgWriter {
  constructor();
  get length(): number;
  reset(): this;
  writeRaw(value: ByteMsgBinaryInput): this;
  writeVarint(value: ByteMsgInt): this;
  writeUint(value: ByteMsgInt): this;
  writeZigZag(value: ByteMsgInt): this;
  writeBool(value: boolean): this;
  writeEnum(value: ByteMsgInt): this;
  writeString(value: string): this;
  writeBytes(value: ByteMsgBinaryInput): this;
  writeFixed32(value: number): this;
  writeFixed64(value: ByteMsgInt): this;
  writePackedVarints(values: ByteMsgInt[]): this;
  writeDeltaVarints(values: ByteMsgInt[]): this;
  writeBoolBitset(values: boolean[]): this;
  writeStringList(values: string[]): this;
  writeFieldHeader(tag: number, wireType: number): this;
  writeVarintField(tag: number, value: ByteMsgInt): this;
  writeUintField(tag: number, value: ByteMsgInt): this;
  writeZigZagField(tag: number, value: ByteMsgInt): this;
  writeBoolField(tag: number, value: boolean): this;
  writeEnumField(tag: number, value: ByteMsgInt): this;
  writeStringField(tag: number, value: string): this;
  writeBytesField(tag: number, value: ByteMsgBinaryInput): this;
  writeMessage(encode: (writer: ByteMsgWriter) => void): this;
  writeMessageField(tag: number, encode: (writer: ByteMsgWriter) => void): this;
  writeListField<T>(tag: number, values: T[], writeItem: (writer: ByteMsgWriter, value: T) => void): this;
  writeMapField<K, V>(
    tag: number,
    values: Map<K, V> | Array<[K, V]> | Record<string, V>,
    writeKey: (writer: ByteMsgWriter, key: K | string) => void,
    writeValue: (writer: ByteMsgWriter, value: V) => void
  ): this;
  finish(): Uint8Array;
}

export declare class ByteMsgReader {
  constructor(value: ByteMsgBinaryInput);
  get offset(): number;
  get length(): number;
  eof(): boolean;
  remaining(): number;
  readByte(): number;
  readVarint(): bigint;
  readVarintNumber(): number;
  readZigZag(): bigint;
  readZigZagNumber(): number;
  readBool(): boolean;
  readBytes(): Uint8Array;
  readBytesView(): Uint8Array;
  readString(): string;
  readFixed32(): number;
  readFixed64(): bigint;
  readPackedVarints(): bigint[];
  readPackedVarintNumbers(): number[];
  readDeltaVarints(): bigint[];
  readDeltaVarintNumbers(): number[];
  readBoolBitset(): boolean[];
  readStringList(): string[];
  readFieldHeader(): {
    tag: number;
    wireType: number;
  };
  readSubReader(): ByteMsgReader;
  readMessage<T>(readValue: (reader: ByteMsgReader) => T): T;
  readList<T>(readItem: (reader: ByteMsgReader, index: number) => T): T[];
  readMap<K, V>(
    readKey: (reader: ByteMsgReader, index: number) => K,
    readValue: (reader: ByteMsgReader, index: number) => V
  ): Map<K, V>;
  skipField(wireType: number): this;
}

export interface ByteMsgResettable {
  reset(): void;
}

export declare class ByteMsgPool<T extends object> {
  constructor(factory: () => T);
  acquire(seed?: Partial<T>): T;
  release(item: T | null | undefined): void;
  size(): number;
}

export interface ByteMsgEnumCodec<TValue extends number | bigint = number | bigint, TName extends string = string> {
  fromValue(value: ByteMsgInt): TValue;
  isDefined(value: ByteMsgInt): boolean;
  getName(value: ByteMsgInt): TName | undefined;
  values(): TValue[];
}

export declare function createEnumCodec<
  TEnum extends Record<string, number | bigint>,
  TValue extends Extract<TEnum[keyof TEnum], number | bigint> = Extract<TEnum[keyof TEnum], number | bigint>,
  TName extends Extract<keyof TEnum, string> = Extract<keyof TEnum, string>
>(
  enumLike: TEnum,
  options?: {
    name?: string;
  }
): ByteMsgEnumCodec<TValue, TName>;
