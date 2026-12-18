import { cursorArgs, toPage } from '../../src/common/pagination';

describe('keyset pagination helpers', () => {
  it('reports hasMore and trims the extra row', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(toPage(rows, 2)).toEqual({ items: [{ id: 'a' }, { id: 'b' }], pageInfo: { nextCursor: 'b', hasMore: true } });
  });
  it('last page has no cursor', () => {
    expect(toPage([{ id: 'a' }], 2).pageInfo).toEqual({ nextCursor: null, hasMore: false });
    expect(toPage([], 2).items).toEqual([]);
  });
  it('builds prisma args (limit+1, skip the cursor row)', () => {
    expect(cursorArgs({ limit: 20 })).toEqual({ take: 21 });
    expect(cursorArgs({ limit: 5, cursor: 'x' })).toEqual({ take: 6, cursor: { id: 'x' }, skip: 1 });
  });
});
