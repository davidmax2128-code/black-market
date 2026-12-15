const passwordRules = [
  (value: string) => value.length >= 10,
  (value: string) => /[a-z]/.test(value),
  (value: string) => /[A-Z]/.test(value),
  (value: string) => /\d/.test(value),
  (value: string) => /[^A-Za-z0-9]/.test(value),
];

export type PasswordStrength = {
  score: number;
  label: "Empty" | "Very weak" | "Weak" | "Fair" | "Strong";
  valid: boolean;
};

export function getPasswordStrength(value: string): PasswordStrength {
  if (!value) return { score: 0, label: "Empty", valid: false };
  const score = passwordRules.filter((rule) => rule(value)).length;
  const label =
    score <= 1
      ? "Very weak"
      : score === 2
        ? "Weak"
        : score <= 4
          ? "Fair"
          : "Strong";

  return { score, label, valid: value.length >= 10 };
}
