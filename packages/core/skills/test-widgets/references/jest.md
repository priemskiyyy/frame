# Run the ESM packages under Jest

```js
// jest.config.js
module.exports = {
  preset: "react-native",
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|@priemskiyyy)/)",
  ],
};
```

pnpm keeps the packages in `node_modules/.pnpm`, where that pattern ignores all of them. With its default `nodeLinker`, use two:

```js
// jest.config.js, with pnpm
module.exports = {
  preset: "react-native",
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|@priemskiyyy|\\.pnpm)/)",
    "node_modules/\\.pnpm/(?!((jest-)?react-native|@react-native(-community)?|@priemskiyyy)[@+])",
  ],
};
```

The packages are ESM only. Vitest and Node's test runner load them as they are; Jest needs `@priemskiyyy` in `transformIgnorePatterns`.
