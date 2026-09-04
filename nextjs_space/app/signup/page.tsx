import { redirect } from 'next/navigation';

/** Public self-registration is disabled. Only ADMIN / super admin can create users. */
export default function SignupPage() {
  redirect('/login');
}
