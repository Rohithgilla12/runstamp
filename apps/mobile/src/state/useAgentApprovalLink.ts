import { useEffect } from 'react';
import * as Linking from 'expo-linking';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { approvalCodeFromUrl } from '../lib/agents';
import type { RootStackParamList } from '../nav/types';

// The launch URL never changes, so a navigator remount (sign out, sign in) must not replay it.
let launchUrlHandled = false;

// Opens Profile > AI agents on the code from a runstamp://agents/approve link. The runner still taps Approve.
export function useAgentApprovalLink() {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  useEffect(() => {
    const open = (url: string | null) => {
      const code = url ? approvalCodeFromUrl(url) : null;
      if (code) nav.navigate('Tabs', { screen: 'Profile', params: { approveCode: code } });
    };
    if (!launchUrlHandled) {
      launchUrlHandled = true;
      Linking.getInitialURL().then(open).catch(() => undefined);
    }
    const sub = Linking.addEventListener('url', ({ url }) => open(url));
    return () => sub.remove();
  }, [nav]);
}
