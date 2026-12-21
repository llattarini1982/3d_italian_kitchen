import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Tap } from '@/components/ui';
import { sampleAnswer, sampleQuestion } from '@/data/chefKnowledge';
import { useRecipe } from '@/data/recipes';
import { ASK_CHEF_HERO } from '@/hologram/config';
import { answerQuestion } from '@/services/chefService';
import { canListen, listen, speak, stopSpeaking } from '@/services/voice';
import { usePro } from '@/state/ProContext';
import {
  FREE_ASK_CHEF_QUESTIONS,
  getAskedThisSession,
  isAskChefLimitReached,
  recordAskChefQuestion,
} from '@/state/proAccess';
import { colors, fonts } from '@/theme/colors';

type Message = { id: string; role: 'user' | 'chef'; text: string };

export default function AskChefScreen() {
  const { recipeId, step, ingredient } = useLocalSearchParams<{
    recipeId?: string;
    step?: string;
    ingredient?: string;
  }>();
  const recipe = useRecipe(recipeId);
  const { isPro } = usePro();
  const [asked, setAsked] = useState(getAskedThisSession);
  const freeLeft = Math.max(0, FREE_ASK_CHEF_QUESTIONS - asked);
  // Opened from an ingredient card: pre-fill a question the user can edit or send as is.
  const [draft, setDraft] = useState(() =>
    ingredient
      ? `Chef Luca, tell me more about the ${ingredient}${recipe ? ` in ${recipe.name}` : ''}. What should I look for, and what can I swap it with?`
      : '',
  );
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const stopListening = useRef<(() => void) | null>(null);
  const thread = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [messages, setMessages] = useState<Message[]>([
    { id: 'q1', role: 'user', text: sampleQuestion },
    { id: 'a1', role: 'chef', text: sampleAnswer },
  ]);

  useEffect(
    () => () => {
      stopListening.current?.();
      stopSpeaking();
    },
    [],
  );

  async function send(text: string) {
    const question = text.trim();
    if (!question || sending) return;
    // Free users get a few questions per app session, then the paywall opens.
    if (isAskChefLimitReached(isPro)) {
      router.push('/paywall');
      return;
    }
    if (!isPro) {
      recordAskChefQuestion();
      setAsked(getAskedThisSession());
    }
    const history = messages.map((message) => ({
      role: message.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: message.text,
    }));
    setMessages((current) => [...current, { id: `q-${Date.now()}`, role: 'user', text: question }]);
    setDraft('');
    setSending(true);
    const reply = await answerQuestion(question, {
      recipeId: recipe?.id,
      stepNumber: step ? Number(step) || undefined : undefined,
      history,
    });
    setSending(false);
    setMessages((current) => [...current, { id: `a-${Date.now()}`, role: 'chef', text: reply.answer }]);
    if (!muted) speak(reply.answer);
  }

  async function onMicPress() {
    if (!listening && isAskChefLimitReached(isPro)) {
      router.push('/paywall');
      return;
    }
    if (listening) {
      stopListening.current?.();
      return;
    }
    if (!canListen) {
      // Expo Go and browsers without speech recognition: keep the demo flow working.
      void send(sampleQuestion);
      return;
    }
    setVoiceNote('');
    setListening(true);
    let heard = '';
    stopListening.current = await listen({
      onResult: (text) => {
        heard = text;
        setDraft(text);
      },
      onEnd: (problem) => {
        setListening(false);
        stopListening.current = null;
        if (problem) setVoiceNote(problem);
        else void send(heard);
      },
    });
  }

  function toggleMute() {
    if (!muted) stopSpeaking();
    setMuted(!muted);
  }

  return (
    <View style={styles.screen}>
      <Image source={ASK_CHEF_HERO} style={styles.hero} contentFit="cover" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Tap onPress={() => router.back()} hitSlop={12} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={24} color={colors.terracottaDark} />
          </Tap>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Italian Kitchen 3D</Text>
            <Text style={styles.subtitle}>Ask the Chef</Text>
            {recipe ? <Text style={styles.recipeHint}>Cooking {recipe.name}</Text> : null}
          </View>
          <Tap
            onPress={toggleMute}
            hitSlop={12}
            accessibilityLabel={muted ? 'Unmute spoken replies' : 'Mute spoken replies'}>
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={24} color={colors.terracottaDark} />
          </Tap>
        </View>

        {!isPro ? (
          <Tap style={styles.proBanner} onPress={() => router.push('/paywall')} accessibilityLabel="Upgrade to Italian Kitchen Pro">
            <Ionicons name="sparkles" size={14} color="#1A120C" />
            <Text style={styles.proBannerText}>
              {freeLeft > 0
                ? `${freeLeft} free ${freeLeft === 1 ? 'question' : 'questions'} left this session · Upgrade to Pro`
                : 'Free questions used · Upgrade to Pro for unlimited Ask the Chef'}
            </Text>
          </Tap>
        ) : null}

        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={thread}
            contentContainerStyle={styles.thread}
            onContentSizeChange={() => thread.current?.scrollToEnd({ animated: true })}>
            {messages.map((message) => (
              <View
                key={message.id}
                style={[styles.bubble, message.role === 'user' ? styles.userBubble : styles.chefBubble]}>
                <Text style={[styles.bubbleText, message.role === 'chef' && styles.chefText]}>{message.text}</Text>
              </View>
            ))}
            {sending ? (
              <View style={[styles.bubble, styles.chefBubble]}>
                <Text style={[styles.bubbleText, styles.chefText]}>…</Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.composer}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask about the recipe"
              placeholderTextColor="#f0d2c4"
              style={styles.input}
              returnKeyType="send"
              accessibilityLabel="Question for the chef"
              onSubmitEditing={() => void send(draft)}
            />
            <Tap style={styles.send} onPress={() => void send(draft)} accessibilityLabel="Send question">
              <Ionicons name="arrow-up" size={18} color={colors.white} />
            </Tap>
          </View>

          <Tap style={[styles.mic, listening && styles.micActive]} onPress={onMicPress} accessibilityLabel="Ask by voice">
            <Ionicons name={listening ? 'mic' : 'mic-outline'} size={28} color={colors.terracotta} />
          </Tap>
          <Text style={styles.micHint}>
            {listening
              ? 'Listening… tap to stop'
              : voiceNote ||
                (canListen
                  ? 'Tap to ask by voice'
                  : 'Voice input needs the installed app. Here the mic asks a sample question.')}
          </Text>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.terracottaDark },
  hero: { ...StyleSheet.absoluteFill, opacity: 0.95 },
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4 },
  headerCopy: { flex: 1, alignItems: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.terracottaDark },
  subtitle: { fontFamily: fonts.sans, color: colors.terracottaDark, fontSize: 16 },
  recipeHint: { fontFamily: fonts.sans, color: colors.ink, marginTop: 2 },
  thread: { padding: 16, gap: 10, paddingBottom: 20 },
  bubble: { maxWidth: '86%', borderRadius: 20, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 12 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.card },
  chefBubble: { alignSelf: 'flex-start', backgroundColor: colors.terracotta },
  bubbleText: { fontFamily: fonts.sans, color: colors.ink, fontSize: 17, lineHeight: 22 },
  chefText: { color: colors.white },
  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    backgroundColor: '#E2B65A',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  proBannerText: { fontFamily: fonts.sansSemi, fontSize: 13, color: '#1A120C' },
  composer: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  input: {
    flex: 1,
    backgroundColor: 'rgba(92, 42, 32, 0.72)',
    borderRadius: 22,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: colors.white,
    fontFamily: fonts.sans,
    fontSize: 17,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.terracotta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mic: {
    alignSelf: 'center',
    marginTop: 12,
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micActive: { backgroundColor: '#ffe8df' },
  micHint: {
    textAlign: 'center',
    color: colors.white,
    fontFamily: fonts.sans,
    fontSize: 12,
    marginTop: 8,
    marginBottom: 8,
    paddingHorizontal: 24,
  },
});
