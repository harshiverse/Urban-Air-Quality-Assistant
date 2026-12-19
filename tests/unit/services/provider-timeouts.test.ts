import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_TIMEOUTS } from '@/lib/constants';
import { DataGovInProvider } from '@/server/providers/air-quality/data-gov-in/data-gov-in.provider';
import { OpenAQProvider } from '@/server/providers/air-quality/openaq/openaq.provider';
import { MockWeatherProvider } from '@/server/providers/weather/mock/mock-weather.provider';
import { OpenWeatherProvider } from '@/server/providers/weather/open-weather/open-weather.provider';
import { getWeatherProvider } from '@/server/providers/weather/weather.factory';

vi.mock('@/lib/env', () => ({ env: { OPENWEATHER_API_KEY: 'weather-test' } }));

describe('upstream request deadlines', () => {
  const request = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', request);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() =>
      AbortSignal.abort(new DOMException('Timed out', 'TimeoutError'))
    );
    request.mockImplementation((_url: string, options: RequestInit) => {
      options.signal?.throwIfAborted();
      throw new Error('Missing abort signal');
    });
  });

  afterEach(() => {
    request.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('applies the data timeout to all Data.gov.in endpoints', async () => {
    const provider = new DataGovInProvider('test');
    expect(await provider.getStations('Delhi')).toEqual([]);
    expect(await provider.getObservationsByStation('station')).toEqual([]);
    expect(await provider.getObservationsByCity('Delhi')).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
    for (const [, options] of request.mock.calls) {
      expect(options.signal.reason.name).toBe('TimeoutError');
    }
    expect(AbortSignal.timeout).toHaveBeenCalledTimes(3);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(API_TIMEOUTS.DATA_PROVIDER);
  });

  it('bounds both OpenAQ requests and handles timeout at either step', async () => {
    const provider = new OpenAQProvider('test');
    expect(await provider.getObservationsByCity('Delhi')).toBeNull();
    request.mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ id: 1 }] }) });
    expect(await provider.getObservationsByCity('Delhi')).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
    for (const [, options] of request.mock.calls) {
      expect(options.signal.reason.name).toBe('TimeoutError');
    }
    expect(AbortSignal.timeout).toHaveBeenCalledTimes(3);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(API_TIMEOUTS.DATA_PROVIDER);
  });

  it('uses validated configuration and falls back for both weather endpoints', async () => {
    const byCity = vi
      .spyOn(MockWeatherProvider.prototype, 'getWeatherByCity')
      .mockResolvedValue(null);
    const byCoords = vi
      .spyOn(MockWeatherProvider.prototype, 'getWeatherByCoords')
      .mockResolvedValue(null);
    const weather = getWeatherProvider();
    expect(weather).toBeInstanceOf(OpenWeatherProvider);
    await weather.getWeatherByCity('Delhi');
    await new OpenWeatherProvider().getWeatherByCoords(28, 77);
    expect(byCity).toHaveBeenCalledWith('Delhi');
    expect(byCoords).toHaveBeenCalledWith(28, 77);
    expect(request).toHaveBeenCalledTimes(2);
    for (const [url, options] of request.mock.calls) {
      expect(url).toContain('appid=weather-test');
      expect(options.signal.reason.name).toBe('TimeoutError');
      expect(options.next.revalidate).toBe(1800);
    }
    expect(AbortSignal.timeout).toHaveBeenCalledTimes(2);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(API_TIMEOUTS.WEATHER_PROVIDER);
  });
});
