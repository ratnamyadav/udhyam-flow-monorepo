import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type TextInput as RNTextInput, View } from 'react-native';
import { Text } from '@/components/text';
import { Button, Notice, TextButton, TextField } from '@/components/ui';
import { emailOtp, signIn } from '@/lib/auth';
import { isEmail } from '@/lib/validate';

const RESEND_AFTER_SECONDS = 30;
const CODE_LENGTH = 6;

// Passwordless sign-in: email → 6-digit code → signed in. Signing in with a
// new email creates the account, so sign-up uses the same form with a name
// field (`askName`). `onSignedIn` runs once the session is stored.
export function EmailCodeForm({
  askName = false,
  submitLabel,
  onSignedIn,
}: {
  askName?: boolean;
  submitLabel: string;
  onSignedIn: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<{
    field: 'name' | 'email' | 'code' | 'form';
    text: string;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<RNTextInput>(null);
  const codeRef = useRef<RNTextInput>(null);
  const verifying = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function fail(field: 'name' | 'email' | 'code' | 'form', text: string) {
    setError({ field, text });
    AccessibilityInfo.announceForAccessibility(text);
  }

  async function run(action: () => Promise<void>, field: 'email' | 'code' | 'form' = 'form') {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      fail(
        field,
        err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.',
      );
    } finally {
      setPending(false);
    }
  }

  async function sendCode(to: string) {
    const res = await emailOtp.sendVerificationOtp({ email: to, type: 'sign-in' });
    if (res.error) {
      throw new Error(
        res.error.status === 429
          ? 'Too many codes requested. Wait a minute, then try again.'
          : "Couldn't send the code. Check the address and try again.",
      );
    }
    setSentTo(to);
    setCode('');
    setCooldown(RESEND_AFTER_SECONDS);
    AccessibilityInfo.announceForAccessibility(`Code sent to ${to}`);
  }

  function onRequest() {
    const to = email.trim().toLowerCase();
    if (askName && name.trim().length < 2) return fail('name', 'Enter your name.');
    if (!isEmail(to)) {
      emailRef.current?.focus();
      return fail('email', 'Enter your email address, like name@example.com.');
    }
    void run(() => sendCode(to), 'email');
  }

  function onVerify(value = code) {
    if (!sentTo || verifying.current || value.trim().length !== CODE_LENGTH) return;
    verifying.current = true;
    void run(async () => {
      try {
        const res = await signIn.emailOtp({
          email: sentTo,
          otp: value.trim(),
          ...(askName && name.trim() ? { name: name.trim() } : {}),
        });
        if (res.error) {
          throw new Error(
            res.error.code === 'TOO_MANY_ATTEMPTS' || res.error.code === 'OTP_EXPIRED'
              ? 'That code can no longer be used. Send a new one.'
              : res.error.code === 'INVALID_OTP'
                ? "That code isn't right. Check the latest email and try again."
                : "Couldn't sign in. Try again.",
          );
        }
        onSignedIn();
      } finally {
        verifying.current = false;
      }
    }, 'code');
  }

  if (sentTo) {
    return (
      <View className="gap-4">
        <Text className="text-base text-ink-mute">
          We emailed a 6-digit code to <Text className="text-ink font-semibold">{sentTo}</Text>. It
          expires in 10 minutes.
        </Text>

        <TextField
          ref={codeRef}
          label="6-digit code"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          importantForAutofill="yes"
          maxLength={CODE_LENGTH}
          autoFocus
          value={code}
          error={error?.field === 'code' ? error.text : null}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, CODE_LENGTH);
            setCode(digits);
            if (error?.field === 'code') setError(null);
            // Typed, pasted or auto-filled: sign in at the sixth digit.
            if (digits.length === CODE_LENGTH && digits !== code) onVerify(digits);
          }}
          onSubmitEditing={() => onVerify()}
          returnKeyType="done"
          className="flex-1 text-xl text-ink py-2.5 tracking-[8px]"
        />

        <Button
          tone="primary"
          label={submitLabel}
          busy={pending}
          busyLabel="Checking…"
          disabled={code.length !== CODE_LENGTH}
          onPress={() => onVerify()}
        />

        <View className="flex-row flex-wrap justify-between">
          <TextButton
            tone="mute"
            label="Use a different email"
            onPress={() => {
              setSentTo(null);
              setError(null);
            }}
          />
          <TextButton
            label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            accessibilityLabel={
              cooldown > 0 ? `Resend code available in ${cooldown} seconds` : 'Resend code'
            }
            disabled={pending || cooldown > 0}
            onPress={() => void run(() => sendCode(sentTo), 'code')}
          />
        </View>
      </View>
    );
  }

  return (
    <View className="gap-4">
      {askName ? (
        <TextField
          label="Your name"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            if (error?.field === 'name') setError(null);
          }}
          error={error?.field === 'name' ? error.text : null}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
      ) : null}

      <TextField
        ref={emailRef}
        label="Email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (error?.field === 'email') setError(null);
        }}
        error={error?.field === 'email' ? error.text : null}
        returnKeyType="send"
        onSubmitEditing={onRequest}
      />

      {error?.field === 'form' ? <Notice tone="danger">{error.text}</Notice> : null}

      <Button
        tone="primary"
        label="Email me a code"
        busy={pending}
        busyLabel="Sending code…"
        onPress={onRequest}
      />
    </View>
  );
}
