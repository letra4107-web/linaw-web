import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabaseClient';
import { useAuth } from './auth/AuthContext';

export function useStudentReadingProfile(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['student-reading-profile', user?.id],
    enabled: Boolean(user?.id) && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('children').select('id, grade_level').eq('auth_uid', user!.id).maybeSingle();
      if (error) throw error;
      return data as { id: string; grade_level: number } | null;
    },
  });
}
