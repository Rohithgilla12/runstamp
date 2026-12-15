import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  formatApprovalCode,
  lastUsedLabel,
  mcpJsonConfig,
  normalizeApprovalCode,
  requestedLabel,
  shortDate,
} from '../../lib/agents';
import { ApiError } from '../../services/api';
import type { AgentToken, CreatedAgentToken, PendingApproval } from '../../services/agentTokens';
import type { AgentTokens } from '../../state/useAgentTokens';
import { LabeledInput, SubHeader } from './bits';

type Approval =
  | { step: 'closed' }
  | { step: 'entry'; input: string; busy: boolean; error: string | null }
  | { step: 'review'; code: string; request: PendingApproval; busy: boolean }
  | { step: 'done'; decision: 'approve' | 'deny'; clientName: string };

const CODE_NOT_FOUND = 'No pending connection for that code. Check it, or start again from your agent.';
const CODE_UNREACHABLE = 'Couldn’t reach Runstamp. Try again in a minute.';
// The agent trades its code for a token a few seconds after approval; the list is re-read once that has had time to land.
const TOKEN_LANDS_MS = 5000;

const approvalError = (e: unknown) => (e instanceof ApiError && e.status === 404 ? CODE_NOT_FOUND : CODE_UNREACHABLE);

interface AgentsScreenProps {
  back: () => void;
  agents: AgentTokens;
  /** A code from a runstamp://agents/approve link, looked up as soon as the screen shows. */
  approveCode?: string;
  onApproveCodeTaken?: () => void;
}

export function AgentsScreen({ back, agents, approveCode, onApproveCodeTaken }: AgentsScreenProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { state, refresh, create, revoke, lookupApproval, decideApproval } = agents;
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [reveal, setReveal] = useState<CreatedAgentToken | null>(null);
  const [approval, setApproval] = useState<Approval>({ step: 'closed' });
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
  }, []);

  const lookup = useCallback(async (code: string) => {
    const input = formatApprovalCode(code);
    setApproval({ step: 'entry', input, busy: true, error: null });
    // A lookup that returns after Cancel must not reopen the panel.
    const settle = (next: Approval) => setApproval((cur) => (cur.step === 'entry' && cur.busy ? next : cur));
    try {
      const request = await lookupApproval(code);
      settle({ step: 'review', code, request, busy: false });
    } catch (e) {
      settle({ step: 'entry', input, busy: false, error: approvalError(e) });
    }
  }, [lookupApproval]);

  useEffect(() => {
    if (!approveCode) return;
    lookup(approveCode);
    onApproveCodeTaken?.();
  }, [approveCode, lookup, onApproveCodeTaken]);

  const handleCodeInput = useCallback((text: string) => {
    const input = formatApprovalCode(text);
    const code = normalizeApprovalCode(input);
    if (code) lookup(code);
    else setApproval({ step: 'entry', input, busy: false, error: null });
  }, [lookup]);

  const handleDecision = useCallback(async (decision: 'approve' | 'deny') => {
    if (approval.step !== 'review' || approval.busy) return;
    const { code, request } = approval;
    setApproval({ ...approval, busy: true });
    try {
      await decideApproval(code, decision);
      setApproval({ step: 'done', decision, clientName: request.clientName });
      if (decision === 'approve') refreshTimer.current = setTimeout(refresh, TOKEN_LANDS_MS);
    } catch (e) {
      setApproval({ step: 'entry', input: formatApprovalCode(code), busy: false, error: approvalError(e) });
    }
  }, [approval, decideApproval, refresh]);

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
        ) : approval.step !== 'closed' ? (
          <ApprovalPanel
            approval={approval}
            atCap={atCap}
            now={now}
            onInput={handleCodeInput}
            onDecision={handleDecision}
            onClose={() => setApproval({ step: 'closed' })}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {state.status === 'ready' && !atCap && (
              <>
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
              </>
            )}
            {atCap && (
              <TText style={{ fontSize: 12, color: c.ink3, lineHeight: 17 }}>
                {AGENT_TOKEN_CAP} connections is the limit. Revoke one to add another.
              </TText>
            )}
            <Pressable
              onPress={() => setApproval({ step: 'entry', input: '', busy: false, error: null })}
              style={({ pressed }) => [{
                padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line,
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                opacity: pressed ? 0.6 : 1,
              }]}
            >
              <Icon.check size={16} color={c.ink} />
              <TText style={{ fontSize: 13, color: c.ink, fontWeight: '500' }}>Approve a connection</TText>
            </Pressable>
            <TText style={{ fontSize: 11, color: c.ink3, lineHeight: 16 }}>
              Claude and ChatGPT connect by sign-in and show a code to approve here. Other agents take a key from New connection.
            </TText>
          </View>
        )}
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
                <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{t.kind === 'oauth' ? 'via OAuth' : `${t.prefix}…`}</TText>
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

function ApprovalPanel({ approval, atCap, now, onInput, onDecision, onClose }: {
  approval: Exclude<Approval, { step: 'closed' }>;
  atCap: boolean;
  now: Date;
  onInput: (text: string) => void;
  onDecision: (decision: 'approve' | 'deny') => void;
  onClose: () => void;
}) {
  const c = useColors();
  const panel = { padding: 16, borderRadius: 12, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line, gap: 14 } as const;
  const solid = { flex: 1, padding: 14, borderRadius: 12, backgroundColor: c.ink, alignItems: 'center' } as const;
  const outline = { flex: 1, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line, alignItems: 'center' } as const;

  if (approval.step === 'entry') {
    return (
      <View style={panel}>
        <View>
          <Eyebrow style={{ color: c.ink3 }}>APPROVE A CONNECTION</Eyebrow>
          <TText style={{ fontSize: 13, color: c.ink2, marginTop: 6, lineHeight: 18 }}>
            Enter the code your agent’s sign-in page is showing.
          </TText>
        </View>
        <LabeledInput
          label="CODE"
          placeholder="XXXX-XXXX"
          value={approval.input}
          maxLength={9}
          autoFocus
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          editable={!approval.busy}
          onChangeText={onInput}
        />
        {approval.busy && <ActivityIndicator color={c.ink3} />}
        {approval.error && <TText style={{ fontSize: 12, color: '#c44a1e', lineHeight: 17 }}>{approval.error}</TText>}
        <Pressable onPress={onClose} hitSlop={8} style={({ pressed }) => ({ alignSelf: 'center', opacity: pressed ? 0.5 : 1 })}>
          <TText style={{ fontSize: 12, color: c.ink2, fontWeight: '500' }}>Cancel</TText>
        </Pressable>
      </View>
    );
  }

  if (approval.step === 'review') {
    const { request, busy } = approval;
    return (
      <View style={panel}>
        <View>
          <Eyebrow style={{ color: c.accent }}>WANTS TO READ YOUR RUNS</Eyebrow>
          <TText variant="serif" style={{ fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: c.ink, marginTop: 6 }}>{request.redirectHost}</TText>
          <TText variant="mono" style={{ fontSize: 11, color: c.ink3, marginTop: 6 }}>
            Calls itself “{request.clientName}” · {requestedLabel(request.createdAt, now)}
          </TText>
        </View>
        <TText style={{ fontSize: 13, color: c.ink2, lineHeight: 18 }}>
          Access goes to whoever runs {request.redirectHost}. Agents pick their own names, so check the address, not the name.
        </TText>
        <TText style={{ fontSize: 13, color: c.ink2, lineHeight: 18 }}>
          Only approve a code shown on your own screen right now.
        </TText>
        {atCap && (
          <TText style={{ fontSize: 12, color: '#c44a1e', lineHeight: 17 }}>
            You already have {AGENT_TOKEN_CAP} connections. Revoke one before approving.
          </TText>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={() => onDecision('deny')} disabled={busy} style={({ pressed }) => [outline, { opacity: pressed || busy ? 0.6 : 1 }]}>
            <TText style={{ fontSize: 13, color: c.ink, fontWeight: '500' }}>Deny</TText>
          </Pressable>
          <Pressable onPress={() => onDecision('approve')} disabled={busy || atCap} style={({ pressed }) => [solid, { opacity: pressed || busy || atCap ? 0.5 : 1 }]}>
            <TText style={{ fontSize: 13, color: c.paper, fontWeight: '500' }}>Approve</TText>
          </Pressable>
        </View>
      </View>
    );
  }

  const approved = approval.decision === 'approve';
  return (
    <View style={panel}>
      <View>
        <Eyebrow style={{ color: c.ink3 }}>{approved ? 'APPROVED' : 'DENIED'}</Eyebrow>
        <TText style={{ fontSize: 13, color: c.ink2, marginTop: 6, lineHeight: 18 }}>
          {approved
            ? `${approval.clientName} can finish connecting. It shows under Connections once it has.`
            : `${approval.clientName} was not connected.`}
        </TText>
      </View>
      <Pressable onPress={onClose} style={({ pressed }) => [solid, { flex: 0, opacity: pressed ? 0.85 : 1 }]}>
        <TText style={{ fontSize: 13, color: c.paper, fontWeight: '500' }}>Done</TText>
      </Pressable>
    </View>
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
