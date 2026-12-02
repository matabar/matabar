import { sessionDeps } from "../../../lib/server"
import { logout } from "../../../lib/session"

export const dynamic = "force-dynamic"

export function POST(request: Request): Promise<Response> {
  return logout(request, sessionDeps)
}
