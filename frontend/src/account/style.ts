import { useCallback, useEffect, useRef, useState } from 'react';

import { isStyle, type Style } from '../../../backend/supabase/functions/_shared/context';
import type { Session } from '../../auth';
import type { Account } from '../../session';
import { rpc } from '../rpc';

export type { Style };
export const styleNames = { simple: 'Sade', sport: 'Spor', classic: 'Klasik' };

export async function loadStyle(session: Session): Promise<Style | null> {
  const value = await rpc(session, 'get_style', {});
  if (value !== null && !isStyle(value)) throw new Error();
  return value;
}

export async function saveStyle(session: Session, style: Style | null): Promise<void> {
  await rpc(session, 'set_style', { value: style });
}

export function useStyle(account: Account) {
  const empty = { account, style: null as Style | null, error: '', saving: false, loading: true };
  const [state, setState] = useState(empty);
  const current = state.account === account ? state : empty;
  const writing = useRef(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    const request = ++revision.current;
    try {
      await account.run(() => loadStyle(account.session), value => {
        if (request !== revision.current) return;
        setState({ account, style: value, error: '', saving: false, loading: false });
      });
    } catch {
      if (request === revision.current) {
        setState(previous => ({ account, style: previous.account === account ? previous.style : null,
          error: 'Stil yüklenemedi. Yeniden dene.', saving: false, loading: false }));
      }
    }
  }, [account]);

  useEffect(() => {
    writing.current = false;
    void refresh();
  }, [refresh]);

  async function save(value: Style | null) {
    if (current.loading || writing.current) return;
    writing.current = true;
    const request = ++revision.current;
    setState({ ...current, saving: true, error: '' });
    try {
      await account.run(() => saveStyle(account.session, value), () => {
        if (request === revision.current) setState({ ...empty, style: value, loading: false });
      });
    } catch {
      if (request === revision.current) setState({ ...current, error: 'Stil kaydedilemedi. Tekrar seç.' });
    } finally {
      if (request === revision.current) writing.current = false;
    }
  }

  return { loading: current.loading, style: current.style, saving: current.saving, error: current.error, refresh, save };
}
