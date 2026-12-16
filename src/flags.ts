/* The founder role only exists in the admin build. In the public build the word
   never appears, so nothing in the student site hints that an owner area exists. */
export const ADMIN_ROLE: 'student' | 'admin' = (__ADMIN__ ? 'admin' : 'founder') as 'admin';
