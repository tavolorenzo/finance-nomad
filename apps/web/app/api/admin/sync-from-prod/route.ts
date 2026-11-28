import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAuthenticatedUser } from '@/lib/supabase/auth-helper'
import { normalizeUserType } from '@/lib/types'
import {
  executeSyncFromProd,
  validateSyncEnvironmentConfig
} from '@/lib/admin/sync-from-prod'

export const dynamic = 'force-dynamic'

export async function POST() {
  // 1. Validar entorno y configuración ANTES de cualquier operación
  const envCheck = validateSyncEnvironmentConfig()
  if (!envCheck.ok) {
    return NextResponse.json({ error: envCheck.error }, { status: envCheck.status })
  }

  // 2. Validar autenticación real en servidor
  const supabase = await createClient()
  const user = await getAuthenticatedUser(supabase)

  if (!user || !user.email) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  if (!user.email_confirmed_at) {
    return NextResponse.json(
      { error: 'Tu correo debe estar verificado para ejecutar la sincronización.' },
      { status: 403 }
    )
  }

  // 3. Verificar rol ADMIN directamente contra la base de datos (server-side)
  const { data: settings, error: settingsError } = await supabase
    .from('user_settings')
    .select('user_type')
    .eq('user_id', user.id)
    .maybeSingle<{ user_type?: string | null }>()

  if (settingsError) {
    return NextResponse.json(
      { error: 'No se pudo verificar el rol del usuario en base de datos.' },
      { status: 500 }
    )
  }

  if (normalizeUserType(settings?.user_type) !== 'ADMIN') {
    return NextResponse.json(
      { error: 'Acceso denegado. Esta operación requiere rol ADMIN.' },
      { status: 403 }
    )
  }

  // 4. Ejecutar sincronización de solo lectura desde Prod hacia Dev
  try {
    const result = await executeSyncFromProd({
      devUserId: user.id,
      devUserEmail: user.email,
      config: envCheck.config
    })
    return NextResponse.json(result, { status: 200 })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado al sincronizar desde producción.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
