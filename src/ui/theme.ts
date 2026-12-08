import { definePreset } from "@primeuix/themes";
import Aura from "@primeuix/themes/aura";

export const maiaTheme = {
  preset: definePreset(Aura, {
    semantic: {
      focusRing: {
        width: "var(--focus-width)",
        style: "solid",
        color: "var(--color-focus)",
        offset: "var(--focus-offset)",
      },
      colorScheme: {
        light: {
          primary: {
            color: "var(--color-action)",
            contrastColor: "var(--color-surface)",
            hoverColor: "var(--color-action-hover)",
            activeColor: "var(--color-workspace-chrome)",
          },
          text: {
            color: "var(--color-ink)",
            mutedColor: "var(--color-muted)",
            hoverColor: "var(--color-action-hover)",
          },
          navigation: {
            item: {
              focusBackground: "var(--color-soft)",
              focusColor: "var(--color-action)",
            },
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
    components: {
      button: {
        root: { borderRadius: "var(--radius-control)" },
        colorScheme: {
          light: {
            root: {
              primary: { focusRing: { color: "var(--color-focus)" } },
              secondary: { focusRing: { color: "var(--color-focus)" } },
            },
            outlined: {
              secondary: {
                color: "var(--color-action)", borderColor: "var(--color-line)",
                hoverBackground: "var(--color-soft)", activeBackground: "var(--color-surface-muted)",
              },
            },
            text: {
              secondary: {
                color: "var(--color-action)",
                hoverBackground: "var(--color-soft)", activeBackground: "var(--color-surface-muted)",
              },
            },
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
