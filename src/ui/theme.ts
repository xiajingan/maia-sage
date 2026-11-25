import { definePreset } from "@primeuix/themes";
import Aura from "@primeuix/themes/aura";

export const maiaTheme = {
  preset: definePreset(Aura, {
    semantic: {
      focusRing: {
        width: "var(--focus-width)",
        style: "solid",
        color: "var(--color-action)",
        offset: "var(--focus-offset)",
      },
      colorScheme: {
        light: {
          primary: {
            color: "var(--color-action)",
            inverseColor: "var(--color-surface)",
            hoverColor: "var(--color-action-hover)",
            activeColor: "var(--color-action-hover)",
          },
          highlight: {
            background: "var(--color-soft)",
            focusBackground: "var(--color-soft)",
            color: "var(--color-action)",
            focusColor: "var(--color-action)",
          },
          content: {
            background: "var(--color-surface)",
            hoverBackground: "var(--color-surface-muted)",
            borderColor: "var(--color-line)",
            color: "var(--color-ink)",
            hoverColor: "var(--color-ink)",
          },
        },
      },
    },
  }),
  options: {
    darkModeSelector: false as const,
    cssLayer: { name: "primevue", order: "primevue" },
  },
};
