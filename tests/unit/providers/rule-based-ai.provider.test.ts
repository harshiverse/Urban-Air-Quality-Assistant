import { describe, expect, it } from 'vitest';
import type { AiGroundingContext } from '@/features/assistant/types';
import { RuleBasedAiProvider } from '@/server/providers/ai/fallback/rule-based-ai.provider';

const context: AiGroundingContext = {
  location: 'Delhi',
  stationName: 'Test station',
  stationCode: 'TEST',
  aqi: 100,
  category: 'SATISFACTORY',
  categoryLabel: 'Satisfactory',
  dominantPollutant: null,
  dominantPollutantName: null,
  pollutants: [],
  isDataSufficient: true,
  dataSufficiencyMessage: '',
  measurementStatus: 'DEMO',
  measurementTimestamp: '2026-12-01T00:00:00Z',
  dataAgeHours: 0,
  isStale: false,
  weather: null,
  historicalSummary: null,
  sourceAttribution: 'Synthetic test fixture',
};

const provider = new RuleBasedAiProvider();
const answer = (userMessage: string, pollutants = context.pollutants) =>
  provider.generateResponse({
    systemPrompt: '',
    userMessage,
    conversationHistory: [],
    context: { ...context, pollutants },
  });

describe('RuleBasedAiProvider pollutant explanations', () => {
  it.each([
    ['What is SO2?', 'Sulphur Dioxide', '80 µg/m³ (24-hour average)'],
    ['What is CO?', 'Carbon Monoxide', '2 mg/m³ (8-hour average); 4 mg/m³ (1-hour average)'],
    ['What is O3?', 'Ozone', '100 µg/m³ (8-hour average); 180 µg/m³ (1-hour average)'],
    ['What is NO2?', 'Nitrogen Dioxide', '80 µg/m³ (24-hour average)'],
    ['Explain PM10', 'PM10', '100 µg/m³ (24-hour average)'],
    ['Explain PM2.5', 'PM2.5', '60 µg/m³ (24-hour average)'],
    ['What is PM2_5?', 'PM2.5', '60 µg/m³ (24-hour average)'],
    ['What is PM25?', 'PM2.5', '60 µg/m³ (24-hour average)'],
  ])(
    'answers "%s" with the requested pollutant and reference standard',
    async (question, name, standard) => {
      const { reply } = await answer(question);
      expect(reply).toContain(`### Understanding ${name}`);
      expect(reply).toContain(standard);
      expect(reply).toContain('Not available');
      expect(reply).not.toContain('undefined');
    }
  );

  it.each(['What is considered safe?', 'What is conditions?', 'What is CO2?'])(
    'does not interpret "%s" as a pollutant explanation',
    async (question) => {
      expect((await answer(question)).reply).not.toContain('### Understanding');
    }
  );

  it('preserves the precautions response for the considered-safe question', async () => {
    expect((await answer('What is considered safe?')).reply).toContain(
      'Recommended Everyday Precautions'
    );
  });

  it('binds the reading to the requested pollutant and handles zero and null explicitly', async () => {
    const readings = [
      {
        pollutant: 'PM2_5',
        name: 'PM2.5',
        concentration: 45,
        unit: 'µg/m³',
        subIndex: null,
        category: null,
      },
      {
        pollutant: 'CO',
        name: 'Carbon Monoxide',
        concentration: 0,
        unit: 'mg/m³',
        subIndex: null,
        category: null,
      },
      {
        pollutant: 'O3',
        name: 'Ozone',
        concentration: null,
        unit: 'µg/m³',
        subIndex: null,
        category: null,
      },
    ] satisfies AiGroundingContext['pollutants'];
    const co = await answer('What is carbon monoxide?', readings);
    expect(co.reply).toContain('Reported concentration in Delhi**: 0 mg/m³');
    expect(co.reply).not.toContain('45 µg/m³');
    expect((await answer('What is ozone?', readings)).reply).toContain('Not available');
  });
});
