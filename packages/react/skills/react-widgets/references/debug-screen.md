# Show which adapter hosts a widget on a debug screen

```tsx
import { useFrameDiagnostics } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

export const HostingAdapter = () => {
  const { widgets } = useFrameDiagnostics();

  return <Text>{widgets.streak.adapter?.name ?? "No adapter yet"}</Text>;
};
```

- Diagnostics never carry a value a widget shows.
- The hook reads the live snapshot during server rendering too, so keep it out of markup a server renders.
