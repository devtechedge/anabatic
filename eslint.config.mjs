import { FlatCompat } from "@eslint/eslintrc";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "next-env.d.ts",
      "AGENTS.md",
    ],
  },
  {
    rules: {
      // BRIEF.md: TypeScript strict with no `any`.
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    files: ["src/components/scene/**/*.tsx"],
    rules: {
      // R3F mutates scene objects and reads refs inside the render loop by design.
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
];

export default eslintConfig;
