import { currentUser } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'

export default async function Home() {
  const user = await currentUser()
  const role = (user?.publicMetadata as { role?: string } | undefined)?.role

  redirect(role === 'manager' ? '/managers-dashboard' : '/trainee/dashboard')
}
