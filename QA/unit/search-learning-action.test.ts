import { expect, it, vi } from "vitest";
import { changeLearning } from "@/app/actions/search-learning";

const { createClient, refresh } = vi.hoisted(() => ({ createClient: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: refresh }));

it("only writes the authenticated user's switch and rejects stale versions", async () => {
  const query = {
    update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({data:null}),
  };
  const getUser = vi.fn().mockResolvedValue({data:{user:null}});
  const from = vi.fn().mockReturnValue(query);
  createClient.mockResolvedValue({auth:{getUser},from});
  expect(await changeLearning("on","v","t")).toBeNull();
  expect(from).not.toHaveBeenCalled();
  getUser.mockResolvedValue({data:{user:{id:"signed-in"}}});
  expect(await changeLearning("off","v","t")).toBeNull();
  expect(query.update).toHaveBeenCalledWith({search_learning_enabled:false});
  expect(query.eq.mock.calls).toEqual([["user_id","signed-in"],["learning_revision","v"],["learning_changed_at","t"]]);
  expect(refresh).not.toHaveBeenCalled();
  query.maybeSingle.mockResolvedValue({data:{search_learning_enabled:false,learning_revision:"fresh",learning_changed_at:"t2"}});
  expect(await changeLearning("reset","v","t")).toEqual({enabled:false,revision:"fresh",changed:"t2"});
  expect(query.update).toHaveBeenLastCalledWith({learning_revision: expect.any(String)});
  expect(refresh).toHaveBeenCalledWith("/preferences");
});
