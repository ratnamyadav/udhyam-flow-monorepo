import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Modal, type TextInput as RNTextInput, View } from 'react-native';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button, TextButton, TextField } from '@/components/ui';
import { emailOtp } from '@/lib/auth';
import { haptic } from '@/lib/haptics';
import { isEmail } from '@/lib/validate';

const CODE_LENGTH = 6;
const RESEND_AFTER_SECONDS = 30;

type AuthError = { code?: string; message?: string; status?: number } | null | undefined;

// Same wording as the web Account page.
function changeEmailError(err: AuthError, fallback: string): string {
  if (err?.code === 'TOO_MANY_ATTEMPTS' || err?.code === 'OTP_EXPIRED') {
    return 'That code can no longer be used. Send a new one.';
  }
  if (err?.code === 'INVALID_OTP') return "That code isn't right. Check the latest email.";
  if (/already in use/i.test(err?.message ?? '')) {
    return 'That email already has its own UdyamFlow account. Use a different one.';
  }
  if (err?.status === 401) return 'Your session ended. Sign in again to continue.';
  if (err?.status === 400 || err?.status === 429) {
    return "We couldn't send a code just now. Wait a minute and try again.";
  }
  return fallback;
}

/**
 * Moves the sign-in to a new address: a code goes there, entering it
 * confirms. The server emails the old address once it's done.
 */
export function ChangeEmailSheet({
  visible,
  currentEmail,
  onClose,
  onChanged,
}: {
  visible: boolean;
  currentEmail: string;
  onClose: () => void;
  onChanged: (newEmail: string) => void;
}) {
  const [step, setStep] = useState<'address' | 'code'>('address');
  const [newEmail, setNewEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ field: 'email' | 'code'; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<RNTextInput>(null);
  const verifying = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function fail(field: 'email' | 'code', text: string) {
    haptic.warning();
    setError({ field, text });
    AccessibilityInfo.announceForAccessibility(text);
  }

  function reset() {
    setStep('address');
    setNewEmail('');
    setCode('');
    setError(null);
    setPending(false);
  }

  async function sendCode() {
    const to = newEmail.trim().toLowerCase();
    if (!isEmail(to)) return fail('email', 'Enter an email address like name@example.com.');
    if (to === currentEmail.toLowerCase()) {
      return fail('email', 'That’s the email you already use.');
    }
    setPending(true);
    setError(null);
    const res = await emailOtp
      .requestEmailChange({ newEmail: to })
      .catch(() => ({ error: { status: 0 } as AuthError }));
    setPending(false);
    if (res?.error) {
      return fail(
        step === 'code' ? 'code' : 'email',
        changeEmailError(res.error, "Couldn't send the code. Check your connection and try again."),
      );
    }
    setNewEmail(to);
    setCode('');
    setStep('code');
    setCooldown(RESEND_AFTER_SECONDS);
    AccessibilityInfo.announceForAccessibility(`Code sent to ${to}`);
  }

  async function confirmCode(value = code) {
    if (verifying.current) return;
    if (value.length !== CODE_LENGTH) {
      codeRef.current?.focus();
      return fail('code', 'Enter the 6-digit code from the email.');
    }
    verifying.current = true;
    setPending(true);
    setError(null);
    const res = await emailOtp
      .changeEmail({ newEmail, otp: value })
      .catch(() => ({ error: { status: 0 } as AuthError }));
    setPending(false);
    verifying.current = false;
    if (res?.error) {
      return fail(
        'code',
        changeEmailError(res.error, "Couldn't change your email. Check your connection."),
      );
    }
    haptic.success();
    const changed = newEmail;
    reset();
    onChanged(changed);
  }

  function close() {
    if (pending) return;
    reset();
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <Screen width="form">
        <Text accessibilityRole="header" className="text-2xl font-display font-semibold text-ink">
          Change your sign-in email
        </Text>
        <Text className="text-base text-ink-mute mt-2">
          You sign in with <Text className="text-ink font-semibold">{currentEmail}</Text> now.
          Workspace emails will go to the new address too.
        </Text>

        {step === 'address' ? (
          <View className="mt-6 gap-4">
            <TextField
              label="New email"
              hint="We'll send a code there to make sure it's yours."
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              autoFocus
              value={newEmail}
              onChangeText={(v) => {
                setNewEmail(v);
                if (error) setError(null);
              }}
              error={error?.field === 'email' ? error.text : null}
              returnKeyType="send"
              onSubmitEditing={() => void sendCode()}
            />
            <Button
              tone="primary"
              label="Send code"
              busy={pending}
              busyLabel="Sending…"
              onPress={() => void sendCode()}
            />
            <Button label={`Keep ${currentEmail}`} onPress={close} disabled={pending} />
          </View>
        ) : (
          <View className="mt-6 gap-4">
            <Text className="text-base text-ink-mute">
              We emailed a 6-digit code to{' '}
              <Text className="text-ink font-semibold">{newEmail}</Text>. It works for 10 minutes.
              If nothing arrives, check spam; that address may also already have its own UdyamFlow
              account.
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
                if (error) setError(null);
                // Typed, pasted or auto-filled: confirm at the sixth digit.
                if (digits.length === CODE_LENGTH && digits !== code) void confirmCode(digits);
              }}
              onSubmitEditing={() => void confirmCode()}
              returnKeyType="done"
              className="flex-1 text-xl text-ink py-2.5 tracking-[8px]"
            />
            <Button
              tone="primary"
              label="Change email"
              busy={pending}
              busyLabel="Checking…"
              disabled={code.length !== CODE_LENGTH}
              onPress={() => void confirmCode()}
            />
            <View className="flex-row flex-wrap justify-between">
              <TextButton
                tone="mute"
                label="Use a different email"
                disabled={pending}
                onPress={() => {
                  setStep('address');
                  setCode('');
                  setError(null);
                }}
              />
              <TextButton
                label={cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
                accessibilityLabel={
                  cooldown > 0
                    ? `Send a new code, available in ${cooldown} seconds`
                    : 'Send a new code'
                }
                disabled={pending || cooldown > 0}
                onPress={() => void sendCode()}
              />
            </View>
            <Button label="Cancel" onPress={close} disabled={pending} />
          </View>
        )}
      </Screen>
    </Modal>
  );
}
