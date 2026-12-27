import { useCallback, useEffect, useRef, useState } from 'react';

import type { Garment } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { type Favorite, listFavorites, removeFavorite, saveFavorite } from './favoriteRepository';

export function useFavorites(account: Account, screen: 'wardrobe' | 'outfits' | 'favorites') {
  const [items, setItems] = useState<Favorite[]>();
  const [personalized, setPersonalized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const writing = useRef(false);
  const refreshAfterWrite = useRef(false);

  useEffect(() => {
    if (!personalized) return;
    account.setRecentOutfits([]);
    return () => account.setRecentOutfits(undefined);
  }, [account, personalized]);

  const refresh = useCallback(() => {
    if (writing.current) {
      refreshAfterWrite.current = true;
      return;
    }
    const request = ++latest.current;
    setLoading(true);
    setError('');
    void account.run(() => listFavorites(account.session), data => {
      if (request !== latest.current) return;
      setItems(data);
      setLoading(false);
    }).catch(() => {
      if (request !== latest.current) return;
      setItems(undefined);
      setLoading(false);
      setError('Favoriler yüklenemedi.');
    });
  }, [account]);

  useEffect(() => {
    refresh();
  }, [refresh, screen]);

  function invalidate() {
    setItems(undefined);
    refresh();
  }

  async function toggle(garments: Garment[], existing?: Favorite) {
    if (!items || loading || writing.current) return;
    writing.current = true;
    setSaving(true);
    setError('');
    let failed = false;
    try {
      await account.run(async () => {
        if (!existing) return saveFavorite(account.session, garments);
        await removeFavorite(account.session, existing.id);
        return null;
      }, saved => {
        setItems(current => current && (saved ? [saved, ...current] : current.filter(item => item.id !== existing?.id)));
      });
    } catch {
      failed = true;
    } finally {
      writing.current = false;
      setSaving(false);
      if (refreshAfterWrite.current) {
        refreshAfterWrite.current = false;
        refresh();
      }
      if (failed) setError('Favori güncellenemedi. Tekrar dene.');
    }
  }

  return { items, loading, saving, error, refresh, invalidate, toggle, personalized, setPersonalized };
}

export type Favorites = ReturnType<typeof useFavorites>;
