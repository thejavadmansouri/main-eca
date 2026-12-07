import { AppointmentsGoogleService } from './appointments-google.service';

describe('appointment Google pull pagination', () => {
  const previous = new Date('2026-10-01T00:00:00Z');
  const started = new Date('2026-12-01T12:00:00Z');

  function setup() {
    const conn = { id: 'calendar-test', calendarId: 'test@example.invalid', lastSyncAt: previous };
    const googleCalendarConnection = {
      findUnique: jest.fn().mockResolvedValue(conn),
      update: jest.fn().mockResolvedValue({}),
    };
    const svc = new AppointmentsGoogleService({ googleCalendarConnection } as never, {} as never);
    const upsert = jest.fn().mockResolvedValue('created');
    Object.defineProperties(svc, {
      oauthConfigured: { get: () => true },
      ensureFreshToken: { value: jest.fn().mockResolvedValue('mock-token') },
      upsertGoogleEvent: { value: upsert },
    });
    return { svc, conn, googleCalendarConnection, upsert, request: jest.spyOn(globalThis, 'fetch') };
  }

  const ok = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
  beforeEach(() => { jest.useFakeTimers({ now: started }); });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  it('walks empty pages and checkpoints after applying all events', async () => {
    const { svc, conn, googleCalendarConnection, upsert, request } = setup();
    request.mockResolvedValueOnce(ok({ items: [{ id: 'first' }], nextPageToken: 'token +/' }));
    request.mockResolvedValueOnce(ok({ items: [], nextPageToken: 'final' }));
    request.mockImplementationOnce(async () => {
      jest.setSystemTime(new Date('2026-12-01T12:02:00Z'));
      expect(googleCalendarConnection.update).not.toHaveBeenCalled();
      return ok({ items: [{ id: 'last' }] });
    });

    await expect(svc.pullFromGoogle(conn.id)).resolves.toEqual({ created: 2, updated: 0, conflicts: 0 });
    const urls = request.mock.calls.map(([url]) => new URL(String(url)));
    expect(urls.map(url => url.searchParams.get('updatedMin'))).toEqual(Array(3).fill(previous.toISOString()));
    expect(urls.map(url => url.searchParams.get('pageToken'))).toEqual([null, 'token +/', 'final']);
    expect(upsert.mock.calls.map(([, , event]) => event.id)).toEqual(['first', 'last']);
    expect(googleCalendarConnection.update).toHaveBeenCalledTimes(1);
    expect(googleCalendarConnection.update).toHaveBeenCalledWith({
      where: { id: conn.id },
      data: expect.objectContaining({ lastSyncAt: started }),
    });
  });

  it('never checkpoints a partial fetch after a later-page failure', async () => {
    const { svc, conn, googleCalendarConnection, upsert, request } = setup();
    request.mockResolvedValueOnce(ok({ items: [{ id: 'first' }], nextPageToken: 'next' }));
    request.mockResolvedValueOnce({ ok: false } as Response);
    await expect(svc.pullFromGoogle(conn.id)).rejects.toThrow('GOOGLE_LIST_EVENTS_FAILED');
    expect(upsert).not.toHaveBeenCalled();
    expect(googleCalendarConnection.update).not.toHaveBeenCalled();
  });

  it('rejects repeated page tokens and leaves the checkpoint unchanged', async () => {
    const { svc, conn, googleCalendarConnection, request } = setup();
    request.mockResolvedValue(ok({ nextPageToken: 'repeated' }));
    await expect(svc.pullFromGoogle(conn.id)).rejects.toThrow('GOOGLE_LIST_EVENTS_REPEATED_PAGE_TOKEN');
    expect(request).toHaveBeenCalledTimes(2);
    expect(googleCalendarConnection.update).not.toHaveBeenCalled();
  });

  it('leaves the checkpoint unchanged when applying an event fails', async () => {
    const { svc, conn, googleCalendarConnection, upsert, request } = setup();
    request.mockResolvedValueOnce(ok({ items: [{ id: 'failed' }] }));
    upsert.mockRejectedValueOnce(new Error('FAILED_TEST_UPSERT'));
    await expect(svc.pullFromGoogle(conn.id)).rejects.toThrow('FAILED_TEST_UPSERT');
    expect(googleCalendarConnection.update).not.toHaveBeenCalled();
  });
});
