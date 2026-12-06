import { ACCENT_PRESETS, PROFESSIONS, type ProfessionId } from '@udyamflow/tokens';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, type TextInput as RNTextInput, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { useToast } from '@/components/feedback';
import { SetupShell } from '@/components/setup-shell';
import { Text } from '@/components/text';
import { Chip, ChipGroup, LoadingScreen, TextField } from '@/components/ui';
import { useSession } from '@/lib/auth';
import { haptic } from '@/lib/haptics';
import { useSetup } from '@/lib/setup';
import { errorMessage, trpc } from '@/lib/trpc';

const DURATIONS = [15, 30, 45, 60, 90];
const DEFAULT_ACCENT = ACCENT_PRESETS[0];

// First team member + first service, so the booking page has something to
// book. Runs as the last setup step, and on its own from the dashboard
// (`?from=dashboard`) for workspaces that were set up without anyone.
export default function SetupTeam() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const standalone = from === 'dashboard';
  const { state, patch } = useSetup();
  const { data: session } = useSession();
  const toast = useToast();
  const titleRef = useRef<RNTextInput>(null);

  const settings = trpc.tenant.getSettings.useQuery(undefined, { enabled: standalone });
  const membership = trpc.auth.activeMembership.useQuery(undefined, { enabled: standalone });
  const locations = trpc.location.list.useQuery();
  const createResource = trpc.resource.create.useMutation();
  const createService = trpc.service.create.useMutation();

  const templateId = (
    standalone ? (settings.data?.profession ?? 'doctor') : state.templateId
  ) as ProfessionId;
  const profession = PROFESSIONS[templateId] ?? PROFESSIONS.doctor;
  const role = profession.resourceLabel.toLowerCase();
  const location = locations.data?.[0];
  const currency = location?.currency === 'USD' ? 'USD' : 'INR';

  const [itsMe, setItsMe] = useState(true);
  const [name, setName] = useState(session?.user.name ?? '');
  const [title, setTitle] = useState('');
  const [serviceName, setServiceName] = useState(profession.slotLabel);
  const [duration, setDuration] = useState(profession.slotDuration);
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Follow the profession (it loads late from the dashboard) until edited.
  const [serviceEdited, setServiceEdited] = useState(false);
  useEffect(() => {
    if (serviceEdited) return;
    setServiceName(profession.slotLabel);
    setDuration(profession.slotDuration);
  }, [profession, serviceEdited]);

  // In the setup flow the workspace already exists; going back would only
  // offer to create it again.
  useFocusEffect(
    useCallback(() => {
      if (standalone) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => sub.remove();
    }, [standalone]),
  );

  const priceNumber = price.trim() === '' ? 0 : Number(price.replace(/,/g, ''));
  const priceInvalid = !Number.isFinite(priceNumber) || priceNumber < 0;
  const busy = createResource.isPending || createService.isPending;

  function leave() {
    if (standalone) router.back();
    else router.replace('/setup/done');
  }

  async function save() {
    setError(null);
    if (name.trim().length < 2) return setError(`Enter the ${role}'s name.`);
    if (serviceName.trim().length < 2) return setError('Name what customers book.');
    if (priceInvalid) return setError('Enter a price, or leave it empty for free.');
    if (!location) return setError('Your location is still loading. Try again in a moment.');

    try {
      // A retry after a failed service save must not add the person twice.
      let resourceId = state.resourceId;
      if (!resourceId) {
        ({ id: resourceId } = await createResource.mutateAsync({
          locationId: location.id,
          name: name.trim(),
          title: title.trim() || undefined,
        }));
        patch({ resourceId, resourceName: name.trim() });
      }
      await createService.mutateAsync({
        name: serviceName.trim(),
        durationMin: duration,
        priceCents: Math.round(priceNumber * 100),
        currency,
        resourceIds: [resourceId],
      });
      haptic.success();
      if (standalone) toast.success(`${name.trim()} can take bookings now`);
      await utils.invalidate();
      leave();
    } catch (err) {
      haptic.warning();
      setError(errorMessage(err, 'Could not save. Try again.'));
    }
  }

  if (standalone && (settings.isLoading || locations.isLoading)) {
    return <LoadingScreen />;
  }

  const s = settings.data;
  const preview = (
    <BookingPreview
      business={standalone ? (membership.data?.organizationName ?? '') : state.business}
      slug={standalone ? (membership.data?.organizationSlug ?? '') : state.slug}
      logoText={standalone ? (s?.logoText ?? '') : state.logoText}
      accent={standalone ? (s?.accent ?? DEFAULT_ACCENT?.accent ?? '') : state.accent}
      accentSoft={
        standalone ? (s?.accentSoft ?? DEFAULT_ACCENT?.accentSoft ?? '') : state.accentSoft
      }
      accentInk={standalone ? (s?.accentInk ?? DEFAULT_ACCENT?.accentInk ?? '') : state.accentInk}
      templateId={templateId}
      locationName={location?.name}
      resourceName={name}
    />
  );

  return (
    <SetupShell
      step="Team"
      title={`Add your first ${role}`}
      subtitle={`Customers pick a ${role} and a time. They're bookable Monday to Friday, 9 am to 6 pm — change hours any time on the web.`}
      canGoBack={standalone}
      preview={preview}
      error={error}
      primary={{ label: standalone ? 'Save' : 'Save and finish', busy, onPress: () => void save() }}
      secondary={{ label: standalone ? 'Cancel' : 'Skip for now', disabled: busy, onPress: leave }}
    >
      <View className="gap-6">
        <ChipGroup label={`Who is the ${role}?`}>
          <Chip
            label="It's me"
            selected={itsMe}
            onPress={() => {
              setItsMe(true);
              setName(session?.user.name ?? '');
            }}
          />
          <Chip
            label="Someone else"
            selected={!itsMe}
            onPress={() => {
              setItsMe(false);
              setName('');
            }}
          />
        </ChipGroup>

        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder={profession.sampleResources[0]?.name}
          autoCapitalize="words"
          maxLength={120}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => titleRef.current?.focus()}
        />
        <TextField
          ref={titleRef}
          label="Title"
          optional
          value={title}
          onChangeText={setTitle}
          placeholder={profession.sampleResources[0]?.title}
          maxLength={120}
          hint="Shown under the name, like a specialty or qualification."
        />

        <View className="border-t border-border pt-6 gap-6">
          <TextField
            label="What customers book"
            value={serviceName}
            onChangeText={(text: string) => {
              setServiceEdited(true);
              setServiceName(text);
            }}
            placeholder={profession.slotLabel}
            maxLength={120}
          />
          <View>
            <Text className="text-sm font-medium text-ink mb-1.5">Length</Text>
            <ChipGroup label="Length">
              {[...new Set([...DURATIONS, profession.slotDuration])]
                .sort((a, z) => a - z)
                .map((min) => (
                  <Chip
                    key={min}
                    label={`${min} min`}
                    selected={duration === min}
                    onPress={() => {
                      setServiceEdited(true);
                      setDuration(min);
                    }}
                  />
                ))}
            </ChipGroup>
          </View>
          <TextField
            label={`Price in ${currency}`}
            optional
            value={price}
            onChangeText={setPrice}
            placeholder="0"
            keyboardType="decimal-pad"
            error={priceInvalid ? 'Enter a number, like 500.' : null}
            hint="Leave empty if customers pay at the visit or it’s free."
          />
        </View>
      </View>
    </SetupShell>
  );
}
