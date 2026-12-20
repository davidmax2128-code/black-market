export function getPasskeyErrorMessage(error: unknown): string {
  if (error instanceof Error && error.name === "NotAllowedError") {
    return "Your browser could not complete the passkey prompt. It may have timed out or been cancelled. Complete the Windows Hello or device prompt, or connect a security key, then try again.";
  }
  if (error instanceof Error) return error.message;
  return "The passkey request could not be completed. Try again or use a compatible security key.";
}

export function getPasskeyReauthenticationPath(status: number): string | null {
  return status === 401 ? "/finance/login?reason=auth_required" : null;
}
