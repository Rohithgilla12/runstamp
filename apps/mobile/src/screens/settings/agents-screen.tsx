import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../design/Icon';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import {
  AGENT_NAME_MAX,
  AGENT_TOKEN_CAP,
  agentName,
  claudeCodeCommand,
  DEFAULT_AGENT_NAME,
  lastUsedLabel,
  mcpJsonConfig,
  shortDate,
} from '../../lib/agents';
import { ApiError } from '../../services/api';
import type { AgentToken, CreatedAgentToken } from '../../services/agentTokens';
import type { AgentTokens } from '../../state/useAgentTokens';
import { LabeledInput, SubHeader } from './bits';

export function AgentsScreen({ back, agents }: { back: () => void; agents: AgentTokens }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { state, refresh, create, revoke } = agents;
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [reveal, setReveal] = useState<CreatedAgentToken | null>(null);

  const handleCreate = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      setReveal(await create(agentName(name)));
      setName('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        Alert.alert('Limit reached', `You can keep ${AGENT_TOKEN_CAP} connections. Revoke one to add another.`);
      } else {
        Alert.alert('Couldn’t create', 'Try again in a minute.');
      }
    } finally {
      setCreating(false);
    }
  }, [creating, create, name]);

  const handleRevoke = useCallback((token: AgentToken) => {
    Alert.alert(
      `Revoke “${token.name}”?`,
      'Any agent using this key loses access straight away.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await revoke(token.id);
            } catch {
              Alert.alert('Couldn’t revoke', 'Try again in a minute.');
            }
          },
        },
      ],
    );
  }, [revoke]);

  const now = new Date();
  const atCap = state.status === 'ready' && state.tokens.length >= AGENT_TOKEN_CAP;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
    >
      <SubHeader back={back} title="AI AGENTS" />
      <View style={{ paddingHorizontal: 20, paddingTop: 14 }}>
        <TText variant="serif" style={{ fontSize: 28, lineHeight: 30, letterSpacing: -0.6, color: c.ink }}>Let an agent read your runs.</TText>
        <TText style={{ fontSize: 13, color: c.ink3, marginTop: 8, lineHeight: 19 }}>
          Connect Claude, a ChatGPT-style desktop agent, Cursor, or any MCP client. Agents can read
          your runs, splits, heart rate, records, stamps, and places. They can’t change anything, and
          they never see GPS coordinates.
        </TText>
      </View>

      <View style={{ paddingHorizontal: 14, paddingTop: 18 }}>
        {reveal ? (
          <RevealPanel created={reveal} onDone={() => setReveal(null)} />
        ) : state.status === 'ready' && !atCap ? (
          <View style={{ gap: 10 }}>
            <LabeledInput
              label="NAME"
              placeholder={DEFAULT_AGENT_NAME}
              value={name}
              maxLength={AGENT_NAME_MAX}
              autoCapitalize="words"
              returnKeyType="done"
              onChangeText={setName}
              onSubmitEditing={handleCreate}
            />
            <Pressable
              onPress={handleCreate}
              disabled={creating}
              style={({ pressed }) => [{
                padding: 14, borderRadius: 12, backgroundColor: c.ink,
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                opacity: pressed || creating ? 0.7 : 1,
              }]}
            >
              <Icon.plus size={16} color={c.paper} />
              <TText style={{ fontSize: 13, color: c.paper, fontWeight: '500' }}>{creating ? 'Creating…' : 'New connection'}</TText>
            </Pressable>
          </View>
        ) : atCap ? (
          <TText style={{ fontSize: 12, color: c.ink3, lineHeight: 17 }}>
            {AGENT_TOKEN_CAP} connections is the limit. Revoke one to add another.
          </TText>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 14, paddingTop: 22 }}>
        <Eyebrow style={{ color: c.ink3, marginBottom: 8 }}>CONNECTIONS</Eyebrow>
        {state.status === 'loading' && (
          <View style={{ paddingVertical: 20, alignItems: 'center' }}>
            <ActivityIndicator color={c.ink3} />
          </View>
        )}
        {state.status === 'error' && (
          <Pressable
            onPress={refresh}
            style={({ pressed }) => ({ padding: 16, borderRadius: 12, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line, borderStyle: 'dashed', opacity: pressed ? 0.7 : 1 })}
          >
            <TText style={{ fontSize: 13, color: c.ink2 }}>Couldn’t load connections.</TText>
            <TText style={{ fontSize: 11, color: c.ink3, marginTop: 4 }}>Tap to try again.</TText>
          </Pressable>
        )}
        {state.status === 'ready' && state.tokens.length === 0 && (
          <View style={{ padding: 16, borderRadius: 12, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line, borderStyle: 'dashed' }}>
            <TText style={{ fontSize: 13, color: c.ink2 }}>No agents connected.</TText>
            <TText style={{ fontSize: 11, color: c.ink3, marginTop: 4, lineHeight: 16 }}>
              Make a connection above, then paste its key into your agent’s MCP settings.
            </TText>
          </View>
        )}
        {state.status === 'ready' && state.tokens.map((t) => (
          <View
            key={t.id}
            style={{
              padding: 14, marginBottom: 8, borderRadius: 12,
              backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line,
              flexDirection: 'row', alignItems: 'center', gap: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink, letterSpacing: -0.2, flexShrink: 1 }} numberOfLines={1}>{t.name}</TText>
                <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{t.prefix}…</TText>
              </View>
              <TText variant="mono" style={{ fontSize: 10, color: c.ink3, marginTop: 4 }}>
                Created {shortDate(t.createdAt)} · {lastUsedLabel(t.lastUsedAt, now)}
              </TText>
            </View>
            <Pressable
              onPress={() => handleRevoke(t)}
              hitSlop={8}
              accessibilityLabel={`Revoke ${t.name}`}
              style={({ pressed }) => ({ padding: 8, borderRadius: 8, opacity: pressed ? 0.5 : 1 })}
            >
              <Icon.trash size={16} color="#c44a1e" />
            </Pressable>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function RevealPanel({ created, onDone }: { created: CreatedAgentToken; onDone: () => void }) {
  const c = useColors();
  const { secret, mcpUrl } = created;
  return (
    <View style={{ padding: 16, borderRadius: 12, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line, gap: 14 }}>
      <View>
        <Eyebrow style={{ color: c.accent }}>SHOWN ONCE</Eyebrow>
        <TText style={{ fontSize: 13, color: c.ink2, marginTop: 6, lineHeight: 18 }}>
          Copy this key for “{created.token.name}” now. It won’t be shown again. If you lose it, revoke
          it and make a new one.
        </TText>
      </View>
      <Field label="KEY" value={secret} />
      <Field label="SERVER URL" value={mcpUrl} />
      <Snippet label="CLAUDE CODE" value={claudeCodeCommand(mcpUrl, secret)} />
      <Snippet label="CLAUDE DESKTOP · CURSOR" value={mcpJsonConfig(mcpUrl, secret)} />
      <Pressable
        onPress={onDone}
        style={({ pressed }) => [{
          padding: 14, borderRadius: 12, backgroundColor: c.ink,
          alignItems: 'center', opacity: pressed ? 0.85 : 1,
        }]}
      >
        <TText style={{ fontSize: 13, color: c.paper, fontWeight: '500' }}>Done</TText>
      </Pressable>
    </View>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Eyebrow style={{ color: c.ink3 }}>{label}</Eyebrow>
      <TText variant="mono" selectable style={{ fontSize: 13, color: c.ink }}>{value}</TText>
    </View>
  );
}

// No clipboard module ships in the native build, so the share sheet's Copy action stands in for one.
function Snippet({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Eyebrow style={{ color: c.ink3 }}>{label}</Eyebrow>
        <Pressable
          onPress={() => Share.share({ message: value })}
          hitSlop={10}
          accessibilityLabel={`Share ${label.toLowerCase()} snippet`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.5 : 1 })}
        >
          <Icon.share size={13} color={c.ink2} />
          <TText style={{ fontSize: 12, color: c.ink2, fontWeight: '500' }}>Share</TText>
        </Pressable>
      </View>
      <View style={{ padding: 10, borderRadius: 8, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line }}>
        <TText variant="mono" selectable style={{ fontSize: 11, lineHeight: 16, color: c.ink }}>{value}</TText>
      </View>
    </View>
  );
}
