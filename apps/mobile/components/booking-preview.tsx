import { PROFESSIONS, type ProfessionId, readableTextOn } from '@udyamflow/tokens';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { AUTH_URL } from '@/lib/env';
import { initialsFor } from '@/lib/setup';

// A miniature of the customer booking page, drawn from what the owner has
// entered so far. It's the thing setup is building, so it updates live as
// they type: name, badge, colors, location and first team member.

const HOST = AUTH_URL.replace(/^https?:\/\//, '');

export function BookingPreview({
  business,
  slug,
  logoText,
  accent,
  accentSoft,
  accentInk,
  templateId,
  locationName,
  resourceName,
}: {
  business: string;
  slug: string;
  logoText: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  templateId: ProfessionId;
  locationName?: string;
  resourceName?: string;
}) {
  const profession = PROFESSIONS[templateId];
  const onAccent = readableTextOn(accent);
  const badge = logoText || initialsFor(business) || 'UF';
  const person = resourceName?.trim() || profession.sampleResources[0]?.name || 'Your team';
  const slots = profession.sampleSlots.slice(2, 5);

  return (
    <View
      accessible
      accessibilityLabel={`Preview of your booking page for ${business || 'your business'}`}
      className="bg-surface border border-border rounded-container overflow-hidden"
    >
      <View className="px-5 pt-4">
        <Text className="text-xs text-ink-mute" numberOfLines={1}>
          {HOST}/book/{slug || 'your-business'}
        </Text>
      </View>

      <View className="p-5 gap-5">
        <View className="flex-row items-center gap-3">
          <View
            style={{ backgroundColor: accent, borderRadius: 12 }}
            className="w-12 h-12 items-center justify-center"
          >
            <Text style={{ color: onAccent }} className="text-base font-display font-semibold">
              {badge}
            </Text>
          </View>
          <View className="flex-1">
            <Text className="text-lg font-display font-semibold text-ink" numberOfLines={2}>
              {business.trim() || 'Your business'}
            </Text>
            <Text className="text-xs text-ink-mute mt-0.5" numberOfLines={1}>
              {locationName?.trim() || profession.name}
            </Text>
          </View>
        </View>

        <View>
          <Text className="text-xs text-ink-mute mb-2">
            Choose a {profession.resourceLabel.toLowerCase()}
          </Text>
          <View
            style={{ borderColor: accent, backgroundColor: accentSoft }}
            className="flex-row items-center gap-2.5 border rounded-control px-3 py-2.5"
          >
            <View
              style={{ backgroundColor: accent }}
              className="w-7 h-7 rounded-full items-center justify-center"
            >
              <Text style={{ color: onAccent }} className="text-xs font-semibold">
                {initialsFor(person)}
              </Text>
            </View>
            <Text style={{ color: accentInk }} className="text-sm font-medium flex-1">
              {person}
            </Text>
          </View>
        </View>

        <View>
          <Text className="text-xs text-ink-mute mb-2">Tomorrow</Text>
          <View className="flex-row gap-2">
            {slots.map((slot, i) => {
              const picked = i === 1;
              return (
                <View
                  key={slot}
                  style={picked ? { borderColor: accent, backgroundColor: accentSoft } : undefined}
                  className={`flex-1 border rounded-control py-2 ${picked ? '' : 'border-border-strong'}`}
                >
                  <Text
                    style={picked ? { color: accentInk } : undefined}
                    className={`text-sm text-center font-display font-semibold ${picked ? '' : 'text-ink'}`}
                  >
                    {slot}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={{ backgroundColor: accent }} className="rounded-control py-3">
          <Text style={{ color: onAccent }} className="text-sm font-semibold text-center">
            Book {profession.slotLabel.toLowerCase()}
          </Text>
        </View>
      </View>
    </View>
  );
}
