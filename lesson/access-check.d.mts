export interface AccessOptions {
  readonly live: boolean;
  readonly auto: boolean;
  readonly project?: string;
  readonly database?: string;
  readonly id?: string;
  readonly ownerUid?: string;
}
export function parseArguments(
  argv: readonly string[],
  environment?: Readonly<Record<string, string | undefined>>,
  terminal?: { readonly stdin?: boolean; readonly stdout?: boolean },
): AccessOptions;
