import type { PublicAppearance } from "./preferences";

export const appearanceSwatches: Record<
  PublicAppearance,
  { bg: string; accent: string; chip1: string; chip2: string }
> = {
  default: {
    bg: "#f8f9fc",
    accent: "#5b4ee6",
    chip1: "#e6e8f5",
    chip2: "#d8dcf0",
  },
  "cute-pastel": {
    bg: "#fff5f8",
    accent: "#ec6fa2",
    chip1: "#fde2ec",
    chip2: "#e8f3ff",
  },
  "swiss-minimal": {
    bg: "#ffffff",
    accent: "#d92626",
    chip1: "#18181b",
    chip2: "#e4e4e7",
  },
  claymorphism: {
    bg: "#f2effc",
    accent: "#7c6cf0",
    chip1: "#dcd5fb",
    chip2: "#d7ecff",
  },
  "manga-halftone": {
    bg: "#faf8f2",
    accent: "#171717",
    chip1: "#e11d48",
    chip2: "#d6d3cb",
  },
  glassmorphism: {
    bg: "#eef4ff",
    accent: "#3b82f6",
    chip1: "#c7dbff",
    chip2: "#ddd6fe",
  },
  "esports-broadcast": {
    bg: "#101624",
    accent: "#06b6d4",
    chip1: "#1e293b",
    chip2: "#f59e0b",
  },
  "retro-arcade": {
    bg: "#140f2d",
    accent: "#ec4899",
    chip1: "#22d3ee",
    chip2: "#a3e635",
  },
  "frutiger-aero": {
    bg: "#e8f9ff",
    accent: "#0ea5e9",
    chip1: "#7dd3fc",
    chip2: "#86efac",
  },
};
