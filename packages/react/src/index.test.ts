import * as api from "src/index";
import { expect, test } from "vitest";

test("the public entry exports exactly these runtime names", () => {
  expect(Object.keys(api).sort()).toEqual([
    "FrameProvider",
    "useFrame",
    "useFrameDiagnostics",
    "useWidget",
    "useWidgetData",
    "useWidgetStatus",
  ]);
});
