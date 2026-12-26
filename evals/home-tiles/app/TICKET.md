# The pickup tile

We use `@priemskiyyy/frame` for home screen widgets. The tablets at the counter have Home Tiles, and its client is `src/homeTiles.ts`. Nothing connects the two yet. Customers share these tablets, and a tile is on the home screen for everybody to see.

## 1. `src/homeTile.ts`

Export `homeTile(definition, { tiles, render })`, a Frame adapter for Home Tiles. Its name is `home-tiles`. `render` turns the data of the widget into the lines of the tile.

- Where Home Tiles does not work, the app can say why.
- When no tile is on the home screen, the app can say so.
- The app can ask for the tile to be drawn again.

## 2. `src/createWidgets.ts`

Export `createWidgets({ tiles })`. It returns a Frame with one widget, `pickup`. Its native name is `Pickup`, and its data is `customer`, a text that is not empty, and `ready`, a whole number of at least 0. Without a customer it shows `{ customer: "Nobody", ready: 0 }`. The tile has two lines: the customer, and `3 ready`.

## 3. `src/signOut.ts`

Export `signOut(widgets)`, for the Frame of `createWidgets`. It takes the customer off the tile. It resolves with `{ mayStillShow }`: whether somebody at the counter may still read the name of the customer who left.

`npm run check` has to be green. Write tests for what you build. Do not use `any`, casts or `!`.
