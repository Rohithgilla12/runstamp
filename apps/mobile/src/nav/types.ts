import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { NativeBottomTabScreenProps } from '@bottom-tabs/react-navigation';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  Onboarding: undefined;
  Activity: { id: string };
  Activities: undefined;
  Editor: { id: string };
  Stamps: { openStampId?: string } | undefined;
  YearInStamps: undefined;
  HealthRuns: undefined;
  Strength: undefined;
  Routine: { id: string };
};

export type TabParamList = {
  Home: undefined;
  Stats: undefined;
  Places: undefined;
  Profile: { approveCode?: string } | undefined;
};

export type RootStackProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
export type TabProps<T extends keyof TabParamList> = CompositeScreenProps<
  NativeBottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;
