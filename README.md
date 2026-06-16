# bytemsg233-lib-typescript

`bytemsg233-lib-typescript` 是给 `bytemsg233` 生成代码和手写前端协议层准备的 JavaScript runtime。

它的目标不是“把 Go runtime 硬搬到 TS”，而是给 Web / Vite / Next.js / React / Vue 项目一个真正顺手的接入面：

- 纯 `js` 运行时，可直接给浏览器和 bundler 用
- 自带 `.d.ts`，前端工程可以直接拿到类型提示
- 零依赖
- 原生支持 varint / zigzag / string / bytes / list / map / nested message
- 内建对象池 `ByteMsgPool`
- 内建 enum helper `createEnumCodec()`，避免业务层回退到裸整数

## 安装

```bash
npm install github:neko233-com/bytemsg233-lib-typescript
```

也可以不依赖 npm 发布，直接从主仓库复制 runtime 到项目：

```bash
bytemsg233 install-lib typescript --to ./vendor/bytemsg233
```

后续发布到 npm 后可以直接：

```bash
npm install bytemsg233-lib-typescript
```

## 快速开始

```js
import {
  ByteMsgWriter,
  ByteMsgReader,
  ByteMsgPool,
  WIRE_TYPE,
  createEnumCodec
} from "bytemsg233-lib-typescript";

export const HeroState = {
  Idle: 0,
  Moving: 1,
  Dead: 2
};

export const HeroStateCodec = createEnumCodec(HeroState, { name: "HeroState" });

export class Hero {
  static pool = new ByteMsgPool(() => new Hero());

  id = 0;
  name = "";
  state = HeroState.Idle;
  tags = [];

  reset() {
    this.id = 0;
    this.name = "";
    this.state = HeroState.Idle;
    this.tags = [];
  }

  static acquire(seed) {
    return Hero.pool.acquire(seed);
  }

  release() {
    Hero.pool.release(this);
  }

  encode() {
    const writer = new ByteMsgWriter();
    writer.writeUintField(1, this.id);
    writer.writeStringField(2, this.name);
    writer.writeEnumField(3, this.state);
    writer.writeListField(4, this.tags, (w, value) => w.writeString(value));
    return writer.finish();
  }

  static decode(input) {
    const hero = Hero.acquire();
    const reader = new ByteMsgReader(input);

    while (!reader.eof()) {
      const { tag, wireType } = reader.readFieldHeader();
      switch (tag) {
        case 1:
          hero.id = reader.readVarintNumber();
          break;
        case 2:
          hero.name = reader.readString();
          break;
        case 3:
          hero.state = HeroStateCodec.fromValue(reader.readVarintNumber());
          break;
        case 4:
          hero.tags = reader.readList((itemReader) => itemReader.readString());
          break;
        default:
          reader.skipField(wireType);
          break;
      }
    }

    return hero;
  }
}
```

## API 设计重点

### 1. Writer / Reader 是前端友好的

```js
const writer = new ByteMsgWriter();
writer.writeUintField(1, 123);
writer.writeStringField(2, "hero");
writer.writeMessageField(3, (nested) => {
  nested.writeBoolField(1, true);
});

const bytes = writer.finish();
```

```js
const reader = new ByteMsgReader(bytes);
while (!reader.eof()) {
  const { tag, wireType } = reader.readFieldHeader();
  // ...
}
```

### 2. Enum 用法不是“恶心的裸整数”

```js
const HeroStateCodec = createEnumCodec(HeroState);

HeroStateCodec.fromValue(1);     // => HeroState.Moving
HeroStateCodec.isDefined(99);    // => false
HeroStateCodec.getName(2);       // => "Dead"
HeroStateCodec.values();         // => [0, 1, 2]
```

### 3. 适合 generated code

这个 runtime 的目标就是给 `bytemsg233` 生成器使用，所以 API 偏向：

- `writeUintField`
- `writeStringField`
- `writeEnumField`
- `writeListField`
- `writeMapField`
- `readList`
- `readMap`
- `skipField`

避免 generated code 里出现太多噪音样板。

## 注意事项

- `readVarint()` 返回 `bigint`
- `readVarintNumber()` 会在超过 `Number.MAX_SAFE_INTEGER` 时抛错
- `uint64 / int64` 场景建议业务层优先使用 `bigint`
- 本库目前聚焦 `bytemsg233` 当前主编码形态：`Varint` 和 `Length-delimited`

## 开发

```bash
npm test
```
