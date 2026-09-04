import bcrypt from 'bcryptjs';

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, 10);
}

export function passwordFields(plain: string) {
  return {
    password: bcrypt.hashSync(plain, 10),
    passwordPlain: plain,
  };
}
