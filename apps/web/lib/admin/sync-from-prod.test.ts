import { describe, it, expect } from 'vitest'
import {
  extractSupabaseProjectRef,
  validateSyncEnvironmentConfig,
  remapUserRows,
  splitParentChildTransactions
} from './sync-from-prod'

describe('sync-from-prod security guards and helpers', () => {
  it('extrae correctamente el project ref desde URLs API, DB directa y Pooler de Supabase', () => {
    expect(extractSupabaseProjectRef('https://abcd1234ef.supabase.co')).toBe('abcd1234ef')
    expect(
      extractSupabaseProjectRef('postgresql://readonly_sync:secret@db.abcd1234ef.supabase.co:5432/postgres')
    ).toBe('abcd1234ef')
    expect(
      extractSupabaseProjectRef(
        'postgresql://readonly_sync.abcd1234ef:secret@aws-0-sa-east-1.pooler.supabase.com:6543/postgres'
      )
    ).toBe('abcd1234ef')
    expect(extractSupabaseProjectRef('not-a-url')).toBeNull()
  })

  it('bloquea la sincronización cuando el entorno es production', () => {
    const res = validateSyncEnvironmentConfig(
      {
        NEXT_PUBLIC_SUPABASE_URL: 'https://devprojref.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'dev-key',
        PROD_READONLY_DATABASE_URL: 'postgresql://readonly_sync:pw@db.prodprojref.supabase.co:5432/postgres'
      } as unknown as NodeJS.ProcessEnv,
      'production'
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.status).toBe(403)
    }
  })

  it('aborta con 400 si origen (prod) y destino (dev) apuntan al mismo proyecto Supabase', () => {
    const res = validateSyncEnvironmentConfig(
      {
        NEXT_PUBLIC_SUPABASE_URL: 'https://sameprojref.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'dev-key',
        PROD_READONLY_DATABASE_URL:
          'postgresql://readonly_sync.sameprojref:pw@aws-0-sa-east-1.pooler.supabase.com:6543/postgres'
      } as unknown as NodeJS.ProcessEnv,
      'development'
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.status).toBe(400)
      expect(res.error).toContain('mismo proyecto')
    }
  })

  it('falla con 503 cuando faltan variables de entorno requeridas', () => {
    const res = validateSyncEnvironmentConfig(
      {
        NEXT_PUBLIC_SUPABASE_URL: 'https://devprojref.supabase.co'
      } as unknown as NodeJS.ProcessEnv,
      'development'
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.status).toBe(503)
    }
  })

  it('acepta configuración válida en entorno development con proyectos distintos', () => {
    const res = validateSyncEnvironmentConfig(
      {
        NEXT_PUBLIC_SUPABASE_URL: 'https://devprojref.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'dev-service-role',
        PROD_READONLY_DATABASE_URL: 'postgresql://readonly_sync:pw@db.prodprojref.supabase.co:5432/postgres',
        PROD_SYNC_USER_ID: '11111111-1111-1111-1111-111111111111'
      } as unknown as NodeJS.ProcessEnv,
      'development'
    )
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.config.prodSyncUserId).toBe('11111111-1111-1111-1111-111111111111')
    }
  })

  it('remapea user_id preservando el resto de columnas', () => {
    const rows = [
      { id: 'acc-1', user_id: 'prod-user', name: 'Caja de ahorro' },
      { id: 'acc-2', user_id: 'prod-user', name: 'Visa' }
    ]
    const mapped = remapUserRows(rows, 'dev-user')
    expect(mapped).toEqual([
      { id: 'acc-1', user_id: 'dev-user', name: 'Caja de ahorro' },
      { id: 'acc-2', user_id: 'dev-user', name: 'Visa' }
    ])
  })

  it('separa transacciones padre e hijas para preservar integridad referencial de parent_transaction_id', () => {
    const txs = [
      { id: 'child-1', parent_transaction_id: 'parent-1' },
      { id: 'parent-1', parent_transaction_id: null },
      { id: 'parent-2', parent_transaction_id: undefined }
    ]
    const { parents, children } = splitParentChildTransactions(txs)
    expect(parents.map((t) => t.id)).toEqual(['parent-1', 'parent-2'])
    expect(children.map((t) => t.id)).toEqual(['child-1'])
  })
})
