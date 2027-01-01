// tests/names.test.js
// Names in other languages for a plant's own lists: saved on create and edit,
// returned by the lists, cleared when blank, refused when they aren't text per language.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');

let agent;
const data = res => res.body.data?.problem || res.body.data?.rootCause || res.body.data?.line || res.body.data;

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
});

afterAll(stopTestApp);

describe('names in other languages', () => {
  test('a problem keeps them through create, list and edit', async () => {
    const created = await expectStatus(await agent.post('/api/problems').send({ problemName: 'Product jam', names: { es: '  Atasco de producto ' } }), 201);
    const id = data(created)._id;
    expect(data(created).names).toEqual({ es: 'Atasco de producto' });

    const list = (await agent.get('/api/problems')).body.data;
    const problems = Array.isArray(list) ? list : list.problems;
    expect(problems.find(p => p._id === id).names).toEqual({ es: 'Atasco de producto' });

    // Editing without names keeps them; a blank one removes it
    await expectStatus(await agent.put(`/api/problems/${id}`).send({ problemName: 'Product jam' }), 200);
    expect((await agent.get('/api/problems')).body.data.find?.(p => p._id === id)?.names
      ?? (await agent.get('/api/problems')).body.data.problems.find(p => p._id === id).names).toEqual({ es: 'Atasco de producto' });
    const cleared = await expectStatus(await agent.put(`/api/problems/${id}`).send({ problemName: 'Product jam', names: { es: ' ' } }), 200);
    expect(data(cleared).names).toBeUndefined();
  });

  test('root causes, lines and deferral reasons take them too', async () => {
    const cause = await expectStatus(await agent.post('/api/resolution/root-causes').send({ key: 'worn_guide', label: 'Worn guide', names: { es: 'Guía desgastada', 'pt-BR': 'Guia gasta' } }), 201);
    expect(data(cause).names).toEqual({ es: 'Guía desgastada', 'pt-BR': 'Guia gasta' });

    const line = await createLine(agent, 'Line Names');
    const edited = await expectStatus(await agent.put(`/api/lines/${line._id}`).send({ name: 'Line Names', names: { es: 'Línea de nombres' } }), 200);
    expect(data(edited).names).toEqual({ es: 'Línea de nombres' });

    const reason = await expectStatus(await agent.post('/api/long-term-reasons').send({ key: 'parts', label: 'Waiting for parts', names: { es: 'Esperando repuestos' } }), 201);
    expect((reason.body.data.reason || reason.body.data).names).toEqual({ es: 'Esperando repuestos' });
  });

  test('"seen before" carries the names of the usual cause and the fix that held', async () => {
    await expectStatus(await agent.post('/api/resolution/actions-taken').send({ key: 'swapped_guide', label: 'Swapped the guide', names: { es: 'Cambió la guía' } }), 201);
    const line = await createLine(agent, 'Line Seen Names');
    const issueId = res => (res.body.data.issue || res.body.data)._id;
    for (let i = 0; i < 2; i++) {
      const id = issueId(await expectStatus(await reportIssue(agent, line._id, { description: 'Jam at the guide' }), 201));
      await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' }), 200);
      await expectStatus(await agent.put(`/api/lines/${line._id}/issues/${id}`).send({
        status: 'resolved', resolution: { rootCause: 'worn_guide', actionsTaken: ['swapped_guide'], additionalComments: 'Fixed' }
      }), 200);
    }
    const open = issueId(await reportIssue(agent, line._id, { description: 'Jam at the guide' }));
    const { seenBefore } = (await agent.get(`/api/lines/${line._id}/issues/${open}/seen-before`)).body.data;
    expect(seenBefore.topCause.names).toEqual({ es: 'Guía desgastada', 'pt-BR': 'Guia gasta' });
    expect(seenBefore.bestFix.rootCauseNames).toEqual({ es: 'Guía desgastada', 'pt-BR': 'Guia gasta' });
    expect(seenBefore.bestFix.actionNames).toEqual([{ es: 'Cambió la guía' }]);
  });

  test('refuses names that are not text per language', async () => {
    for (const names of [{ spanish: 'x' }, { es: 5 }, { es: '<b>x</b>' }, { es: 'x'.repeat(101) }, ['es']]) {
      const res = await agent.post('/api/problems').send({ problemName: `Bad ${Math.random()}`, names });
      expect(res.status).toBe(400);
    }
  });
});
