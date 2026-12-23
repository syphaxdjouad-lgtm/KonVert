'use client'

import { useRef, useState, type ReactNode } from 'react'
import { keepThisVersion, PageConflictError, type PageTarget } from '@/lib/pages/save-page'
import { ConflictDialog } from './ConflictDialog'

/** Page modifiée ailleurs : l'enregistrement attend le choix du client. */
export function useSaveConflict(target: PageTarget): {
  saveOrAsk: (save: () => Promise<string>) => Promise<string>
  dialog: ReactNode
} {
  const choiceRef = useRef<Promise<void> | null>(null)
  const [keep, setKeep] = useState<(() => void) | null>(null)

  async function saveOrAsk(save: () => Promise<string>): Promise<string> {
    try {
      return await save()
    } catch (err) {
      if (!(err instanceof PageConflictError)) throw err
      choiceRef.current ??= new Promise<void>((resolve) => {
        setKeep(() => () => {
          choiceRef.current = null
          setKeep(null)
          keepThisVersion(target)
          resolve()
        })
      })
      await choiceRef.current
      return save()
    }
  }

  return { saveOrAsk, dialog: keep && <ConflictDialog onKeep={keep} onReload={() => window.location.reload()} /> }
}
