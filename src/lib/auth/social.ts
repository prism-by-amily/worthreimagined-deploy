export const socialProviders = { google: "Google", apple: "Apple" } as const;
export type SocialProvider = keyof typeof socialProviders;

/**
 * Google is always offered. Apple has no shared test keys, so its button stays
 * hidden until this deployment's Neon Auth branch has our own Apple keys.
 */
export function offeredProviders(appleSignIn: string | undefined): SocialProvider[] {
  return appleSignIn === "true" ? ["google", "apple"] : ["google"];
}

/**
 * Which provider a failed sign-in came back from. The sign-in service adds its
 * own `error` to ours, so the URL can hold several.
 */
export function failedProvider(error: string | string[] | undefined): SocialProvider | null {
  const value = [error].flat().find((item) => item !== undefined && Object.hasOwn(socialProviders, item));
  return (value as SocialProvider | undefined) ?? null;
}
