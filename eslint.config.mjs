import nextVitals from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";

const eslintConfig = [
  ...nextVitals,
  ...tseslint.configs.recommended,
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "out/**",
      "build/**",
      ".open-next/**",
      ".wrangler/**",
      ".worktrees/**",
      ".github/modernize/.runtime/**",
      "next-env.d.ts",
    ],
  },
  // Keep the existing lint baseline; these compiler checks need separate refactors.
  {
    rules: {
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
];

export default eslintConfig;
