import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { SetupShell } from '@/components/setup-shell';
import { Text } from '@/components/text';
import { Button, Card, Chip, ChipGroup, IconButton, TextField } from '@/components/ui';
import { organization } from '@/lib/auth';
import { formatZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import {
  CURRENCIES,
  type Currency,
  defaultCurrencyFor,
  deviceTimezone,
  initialsFor,
  type SetupLocation,
  timezoneCity,
  timezoneOptions,
  useSetup,
} from '@/lib/setup';
import { colors } from '@/lib/theme';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';

/** "Kolkata (India time)" — never the raw zone id. */
function zoneLabel(zone: string) {
  const friendly = formatZone(zone);
  const city = timezoneCity(zone);
  return friendly && friendly !== zone && friendly !== city ? `${city} (${friendly})` : city;
}

const MIN_NAME = 2;

export default function SetupLocationStep() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const { state, patch } = useSetup();
  const createOrg = trpc.onboarding.createOrganization.useMutation();

  const zones = useMemo(timezoneOptions, []);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [timezone, setTimezone] = useState(deviceTimezone);
  const [currency, setCurrency] = useState<Currency>(() => defaultCurrencyFor(deviceTimezone()));
  const [pickingZone, setPickingZone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draftName = name.trim();
  const draft: SetupLocation | null =
    draftName.length >= MIN_NAME
      ? { key: `${Date.now()}`, name: draftName, address: address.trim(), timezone, currency }
      : null;
  const all = draft ? [...state.locations, draft] : state.locations;
  const created = !!state.organizationId;

  function addAnother() {
    if (!draft) {
      setError(`Enter a location name of at least ${MIN_NAME} characters first.`);
      return;
    }
    haptic.tap();
    setError(null);
    patch({ locations: [...state.locations, draft] });
    setName('');
    setAddress('');
  }

  async function create() {
    setError(null);
    if (created) {
      router.replace('/setup/team');
      return;
    }
    if (draftName.length > 0 && draftName.length < MIN_NAME) {
      setError(`Location names need at least ${MIN_NAME} characters.`);
      return;
    }
    if (all.length === 0) {
      setError('Add where you take bookings — a clinic, studio, court or "Online".');
      return;
    }

    try {
      const { organizationId } = await createOrg.mutateAsync({
        name: state.business.trim(),
        slug: state.slug,
        templateId: state.templateId,
        brand: {
          accent: state.accent,
          accentSoft: state.accentSoft,
          accentInk: state.accentInk,
          logoText: (state.logoText || initialsFor(state.business)).slice(0, 4) || undefined,
        },
        locations: all.map((l) => ({
          name: l.name,
          address: l.address || undefined,
          timezone: l.timezone,
          currency: l.currency,
        })),
      });
      haptic.success();
      patch({ organizationId, locations: all });

      // The server already made it the active workspace on this session;
      // refresh the client's copy, then everything cached for "no workspace".
      await organization.setActive({ organizationId }).catch(() => {});
      await utils.invalidate();
      router.replace('/setup/team');
    } catch (err) {
      haptic.warning();
      if (trpcErrorCode(err) === 'CONFLICT') {
        // The booking link is taken: send them to the one field that fixes it.
        patch({ slugError: errorMessage(err), locations: all });
        router.dismissTo('/setup');
        return;
      }
      setError(errorMessage(err, 'Could not create your workspace. Try again.'));
    }
  }

  const lastLocation = all[all.length - 1];

  return (
    <SetupShell
      step="Location"
      title="Where do customers come to you?"
      subtitle="Each location keeps its own timezone, currency and team. Working from home or online? Call it that."
      preview={<BookingPreview {...state} locationName={lastLocation?.name} />}
      error={error}
      primary={{
        label: created ? 'Continue' : 'Create workspace',
        busy: createOrg.isPending,
        onPress: () => void create(),
      }}
    >
      <View className="gap-6">
        {state.locations.length > 0 ? (
          <Card padded={false}>
            {state.locations.map((l, i) => (
              <View
                key={l.key}
                className={`flex-row items-center gap-3 px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}
              >
                <Feather name="map-pin" size={18} color={colors.inkMute} />
                <View className="flex-1">
                  <Text className="text-base font-medium text-ink">{l.name}</Text>
                  <Text className="text-sm text-ink-mute">
                    {[l.address, timezoneCity(l.timezone), l.currency].filter(Boolean).join(', ')}
                  </Text>
                </View>
                {created ? null : (
                  <IconButton
                    icon="x"
                    label={`Remove ${l.name}`}
                    color={colors.inkMute}
                    onPress={() =>
                      patch({ locations: state.locations.filter((x) => x.key !== l.key) })
                    }
                  />
                )}
              </View>
            ))}
          </Card>
        ) : null}

        {created ? null : (
          <>
            <TextField
              label={state.locations.length > 0 ? 'Another location' : 'Location name'}
              value={name}
              onChangeText={setName}
              placeholder="e.g. Powai Clinic"
              autoCapitalize="words"
              maxLength={120}
            />
            <TextField
              label="Area or address"
              optional
              value={address}
              onChangeText={setAddress}
              placeholder="e.g. Hiranandani Gardens, Mumbai"
              maxLength={300}
            />

            <View>
              <Text className="text-sm font-medium text-ink mb-1.5">Time zone</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Time zone ${zoneLabel(timezone)}. Change`}
                accessibilityState={{ expanded: pickingZone }}
                onPress={() => setPickingZone((v) => !v)}
                className="min-h-12 flex-row items-center bg-surface border border-border-strong rounded-control px-3 py-3 active:opacity-90"
              >
                <Text className="flex-1 text-base text-ink">{zoneLabel(timezone)}</Text>
                <Text className="text-sm text-ink-mute mr-1">
                  {pickingZone ? 'Done' : 'Change'}
                </Text>
                <Feather
                  name={pickingZone ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.inkMute}
                />
              </Pressable>
              {pickingZone ? (
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Time zone"
                  className="bg-surface border border-border rounded-control mt-2 overflow-hidden"
                >
                  {zones.map((zone, i) => {
                    const on = zone === timezone;
                    return (
                      <Pressable
                        key={zone}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        onPress={() => {
                          haptic.tap();
                          setTimezone(zone);
                          setCurrency(defaultCurrencyFor(zone));
                          setPickingZone(false);
                        }}
                        className={`min-h-11 flex-row items-center px-3 py-3 active:bg-surface-mute ${
                          i > 0 ? 'border-t border-border' : ''
                        }`}
                      >
                        <Text
                          className={`flex-1 text-base ${on ? 'text-ink font-semibold' : 'text-ink'}`}
                        >
                          {zoneLabel(zone)}
                        </Text>
                        {on ? <Feather name="check" size={18} color={colors.ink} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>

            <View>
              <Text className="text-sm font-medium text-ink mb-1.5">Currency</Text>
              <ChipGroup label="Currency">
                {CURRENCIES.map((c) => (
                  <Chip
                    key={c}
                    label={c === 'INR' ? '₹ Rupee (INR)' : '$ Dollar (USD)'}
                    selected={currency === c}
                    onPress={() => setCurrency(c)}
                  />
                ))}
              </ChipGroup>
            </View>

            <Button label="Add another location" icon="plus" onPress={addAnother} />
          </>
        )}
      </View>
    </SetupShell>
  );
}
