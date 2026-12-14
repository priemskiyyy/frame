type HabitState = { habit: string; days: number };

export declare const habitStore: {
  getState: () => HabitState;
  subscribe: (listener: () => void) => () => void;
};
