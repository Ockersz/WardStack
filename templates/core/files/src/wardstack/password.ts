import bcrypt from "bcryptjs";

const ROUNDS = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

let dummyHash: Promise<string> | undefined;

/** Compared against when the email is unknown, so a failed login takes the same time either way. */
export function timingDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("wardstack-timing-dummy");
  return dummyHash;
}
