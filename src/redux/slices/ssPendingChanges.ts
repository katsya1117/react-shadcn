import type { GetFolderCollaborationsResponse } from "@/api";
import type { RoleType } from "@/types/ss";

/*
 * ============================================================================
 * このファイルは何をするものか（全体像）
 * ============================================================================
 *
 * 【問題】
 *   Box は、変更（追加・削除・ロール変更）の直後に一覧を取得すると、
 *   その変更がまだ反映されていない、古い一覧を返すことがある（結果整合）。
 *   取得結果をそのまま画面に出すと、削除した人が復活するなど、変更が元に戻って見える。
 *
 * 【対策】
 *   - 取得した一覧（「本物」）は、加工せずに、そのまま state に保存する。
 *   - 自分が成功させた変更は、別に「メモ」（PendingChange）として覚えておく。
 *   - 画面に出すときだけ、本物にメモを重ねて、「表示用の一覧」を作る。
 *   - Box が追いついたら、メモを捨てる。追いつかなくても、一定時間（60 秒）で捨てる。
 *
 * 【ここにある 3 つの関数】
 *   applyPendingChanges        本物 + メモ → 表示用の一覧を作る（画面に出す直前に使う）
 *   evaluateMutationConvergence 1 件のメモについて、Box が追いついたかを判定する
 *   reconcilePendingMutations  取得のたびに、全メモを整理する（上の判定を使う）
 *
 * 【流れの例】 フォルダ A で、田中さんを削除した場合
 *
 *   ① 削除が成功 → メモ「田中さん（c1）を削除した」を記録する        （ssSlice の reducer）
 *   ② 画面は、本物の一覧（まだ田中さんを含む）にメモを重ねて表示する
 *                                         → 田中さんは出ない        （applyPendingChanges）
 *   ③ 別のフォルダへ移動して戻る → A を取得する。Box がまだ古く、田中さんを返す
 *                                         → 本物は古いが、メモが重なり、田中さんは出ない
 *   ④ 次に A（または、A の子孫の B）を取得したとき、Box が追いつき、田中さんが一覧から消えていた
 *                                         → 「追いついた」と判定して、メモを捨てる
 *                                                                  （reconcilePendingMutations）
 *      メモを捨てるとき、手元に残っている古い一覧にも、その変更を反映しておく（ssSlice 側）。
 *      そうしないと、古い一覧（田中さんを含む）が、補正なしで見えてしまう。
 *   ⑤ ④より前に 60 秒たったら、追いついたか分からなくても、メモを捨てる
 */

/**
 * 保留した変更（自分が成功させた追加・削除・ロール変更）のメモ。
 * Box の一覧が、変更に追いつくまで、取得結果に重ねて表示するために持つ。
 *
 * folderId は、3 種類とも「その設定を行ったフォルダ（継承元）」。
 * - 親フォルダ A に設定したコラボレーションは、子フォルダ B の一覧にも、継承行として、同じ ID で出る。
 * - 子フォルダ B の画面から、その継承行を削除した場合も、folderId は、B ではなく A（継承元）になる。
 * 収束（追いついたか）の判定は、この folderId のフォルダ、またはその子孫を取得したときに行う。
 *   - 子孫の一覧にも、継承行として、同じ ID で入る（Box の仕様）ので、子孫の一覧で見つけて、判定してよい。
 *   - 祖先の一覧には、この設定は出ない（子の設定は、親に影響しない）ので、祖先や、無関係なフォルダの取得では、判定しない。
 *     （特に削除は、祖先の一覧に「無い」のは当然なので、判定すると、誤って収束と見なす）
 */
export type PendingChange = {
  /** `${type}:${collaborationId}:${at}`。メモを区別するための文字列 */
  id: string;
  /** 記録した時刻（ミリ秒）。期限切れ（PENDING_TTL_MS）の起点 */
  at: number;
} & (
  // 追加。row は、追加の API が返した行（そのまま表示に足す）
  | { type: "create"; folderId: string; row: GetFolderCollaborationsResponse }
  // 削除。
  | {
      type: "delete";
      folderId: string;
      collaborationId: string;
      /**
       * その行が、本物の一覧（Box が返した内容）に、一度でも出たか。
       *
       * 削除は、「一覧に無い」ことで、追いついたと判定する。しかし、「無い」には 2 つの意味がある。
       *   - 消えた（Box が削除を反映した）
       *   - 最初から、一覧に出ていない（追加した直後で、Box がまだ追加も反映していない）
       * 後者を、「消えた」と取り違えないよう、「一度は出た」ことを確認してから判定する。
       * 追加した直後に削除した行は、false で始まる。
       */
      hasAppeared: boolean;
    }
  // ロール変更。role は、変更後のロール
  | {
      type: "update";
      folderId: string;
      collaborationId: string;
      role: RoleType;
      /**
       * 記録の時点で、本物の一覧（Box が返した内容）にあった、その行のロール。一覧に無かった行は undefined。
       *
       * ロール変更は、「その行が、変更後のロールで、一覧にある」ことで、追いついたと判定する。
       * しかし、変更後のロールが、記録の時点の本物のロールと、同じなら、一覧が同じ値でも、
       * 「追いついた」のか、「まだ何も反映されていない（古い）」のか、区別できない。
       * 例: viewer → editor → viewer と続けて変更すると、2 回目の変更後（viewer）は、古い一覧（viewer）と同じ。
       * その場合は、一覧の値では判定せず、期限で外す。
       */
      roleBefore?: RoleType;
    }
);

/** メモを持ち続ける時間（ミリ秒）。超えたら、追いついたか確認できなくても、捨てる（暫定値） */
export const PENDING_TTL_MS = 60_000;

export type ReconcileCheckResult = {
  /** Box の一覧が、この変更に追いついたか */
  converged: boolean;
  /** 次に保持するメモ（削除の hasAppeared を更新したもの。それ以外は、渡されたものと同じ） */
  nextMutation: PendingChange;
};

/**
 * 取得した一覧（Box が返した、そのままの行）が、1 件の変更に追いついたかを判定する。
 *
 * 判定の考え方（Box の一覧が、メモの内容を、すでに反映しているか）:
 *   追加       追加した行が、一覧に「ある」
 *   ロール変更 その行が一覧にあり、ロールが変更後と「同じ」
 *              （ただし、変更後のロールが、記録の時点の本物のロールと同じなら、一覧の値では判定しない）
 *   削除       一度は一覧に出て（hasAppeared）、いまは「無い」
 *
 * 「この一覧が、判定の対象のフォルダ（継承元か、その子孫）のものか」は、ここでは見ない。
 * 呼び出し側（reconcilePendingMutations）が、判定してから、この関数を呼ぶ。
 */
export const evaluateMutationConvergence = (
  mutation: PendingChange,
  items: GetFolderCollaborationsResponse[],
): ReconcileCheckResult => {
  switch (mutation.type) {
    case "create":
      return {
        // 追加した行の ID が、一覧にあれば、Box が追加を反映した
        converged: items.some((item) => item.id === mutation.row.id),
        nextMutation: mutation,
      };
    case "update":
      return {
        // その行があり、ロールが変更後と同じなら、Box が変更を反映した。
        // 行が無い場合は、追いついた証拠にならない（変更を反映したことにはならない）ので、未収束。
        // 変更後のロールが、記録の時点の本物のロール（roleBefore）と同じなら、一覧が同じ値でも、
        // 追いついたとは言えないので、一覧では判定しない（期限で外す）。
        converged:
          mutation.roleBefore !== mutation.role &&
          items.some(
            (item) =>
              item.id === mutation.collaborationId &&
              item.role === mutation.role,
          ),
        nextMutation: mutation,
      };
    case "delete": {
      // その行が、この一覧に、いま出ているか
      const existsNow = items.some(
        (item) => item.id === mutation.collaborationId,
      );
      // 一度でも出たことがあれば、true のまま。今回出ていれば、true にする
      const hasAppeared = mutation.hasAppeared || existsNow;
      return {
        // 「一度出たことがあり、いまは無い」ときだけ、「消えた」と見なす。
        // 一度も出ていなくて、いま無いだけなら、最初から出ていない可能性があるので、判定しない
        converged: hasAppeared && !existsNow,
        // hasAppeared の更新を、次に持ち越す
        nextMutation: { ...mutation, hasAppeared },
      };
    }
  }
};

export type ReconcilePendingMutationsParams = {
  /** いま持っているメモ（記録した順） */
  pendingChanges: PendingChange[];
  /** 取得したフォルダの ID */
  fetchedFolderId: string;
  /** 取得したフォルダの祖先の ID（取得したフォルダが、メモの継承元の子孫かを、判定するために使う） */
  fetchedAncestorIds: string[];
  /** 取得した一覧（Box が返した、そのままの行） */
  items: GetFolderCollaborationsResponse[];
  /** いまの時刻（ミリ秒）。期限切れの判定に使う。関数の中で時刻を取らず、呼び出し側から渡す */
  now: number;
  /** メモを持ち続ける時間。省略すると PENDING_TTL_MS */
  ttlMs?: number;
};

export type ReconcilePendingMutationsResult = {
  /** 引き続き保持するメモ */
  pendingChanges: PendingChange[];
  /**
   * この取得で、追いついたと判定して、捨てたメモ。
   * 呼び出し側は、手元に残っている古い一覧にも、この変更を反映する（捨てた後、古い一覧が、補正なしで見えないように）。
   */
  convergedChanges: PendingChange[];
  /** 期限切れで、追いついたか確認できないまま、捨てたメモ（記録用。利用者への警告には使わない） */
  expiredChanges: PendingChange[];
};

/**
 * 一覧を取得するたびに呼び、全メモを整理する。メモごとに、次の順で処理する。
 *
 *   1. 取得したフォルダが、メモの folderId（継承元）と同じか、その子孫なら、追いついたかを判定する。
 *      追いついていれば、メモを捨てる（もう補正は要らない。convergedChanges に入れる）。
 *      追いついていなければ、次へ（削除の hasAppeared は、ここで更新する）。
 *      ※ 取得したフォルダが、継承元の祖先や、無関係なフォルダなら、判定しない。
 *        そのフォルダの一覧には、この設定が、出ないため（「無い」ことは、追いついた証拠にならない）。
 *   2. 追いついておらず、記録から ttlMs 以上たっていれば、黙って捨てる（expiredChanges に入れる）。
 *      この判定は、取得したフォルダと無関係に行う。
 *   3. それ以外は、保持する。
 *
 * 時間を数えるタイマーは動いていない。「取得のたびに、いまの時刻と記録の時刻を比べる」だけ。
 * 取得が起きなければ、期限を過ぎても、メモは残る（表示は補正されたままで、害はない）。
 */
export const reconcilePendingMutations = ({
  pendingChanges,
  fetchedFolderId,
  fetchedAncestorIds,
  items,
  now,
  ttlMs = PENDING_TTL_MS,
}: ReconcilePendingMutationsParams): ReconcilePendingMutationsResult => {
  const kept: PendingChange[] = [];
  const converged: PendingChange[] = [];
  const expired: PendingChange[] = [];

  for (const mutation of pendingChanges) {
    let current = mutation;

    // 1. 取得したフォルダが、このメモの継承元のフォルダか、その子孫なら、追いついたかを判定する
    const judgeable =
      mutation.folderId === fetchedFolderId ||
      fetchedAncestorIds.includes(mutation.folderId);
    if (judgeable) {
      const result = evaluateMutationConvergence(mutation, items);
      if (result.converged) {
        converged.push(mutation); // 追いついた。保持も、期限切れの記録もせず、捨てる
        continue;
      }
      current = result.nextMutation; // 追いついていない。更新があれば（hasAppeared）、持ち越す
    }

    // 2. 期限切れなら、黙って捨てる。3. そうでなければ、保持する
    if (now - current.at >= ttlMs) {
      expired.push(current);
    } else {
      kept.push(current);
    }
  }

  return {
    pendingChanges: kept,
    convergedChanges: converged,
    expiredChanges: expired,
  };
};

/**
 * 本物の一覧に、メモを、記録した順に重ねて、表示用の一覧を作る。
 * 画面に出す直前（ssSlice の collaborationRowsSelector）で呼ばれる。state には保存しない。
 *
 * 渡すメモ（relevantMutations）は、表示するフォルダに関係するものだけに、呼び出し側（selector）が、絞っておく。
 * 「関係する」とは、メモの folderId（設定を行ったフォルダ）が、表示するフォルダ自身か、その祖先であること。
 * その行が、表示するフォルダの一覧に出るのは、設定元が、そのフォルダ自身か祖先のときだけだから。
 *
 * メモの種類ごとの重ね方:
 *   削除       該当 ID の行を外す。
 *   ロール変更 該当 ID の行のロールを、変更後に書き換える。
 *   追加       その行が、まだ一覧に無ければ足す。
 *              （子孫のフォルダでは、継承行として出す。Box がまだ古くて、子フォルダの一覧に、追加した行が無い間の補正）
 *
 * 記録した順に重ねるので、「追加 → すぐ削除」なら、足してから外れて、画面に出ない。
 * 同じ ID の行は、2 回足さない（Box が追いついて、本物の一覧に、同じ行が出ても、重複しない）。
 *
 * 元の配列（items）は、書き換えない。メモが無ければ、items を、そのまま返す。
 *
 * @param items そのフォルダの、本物の一覧（Box が返した、そのままの行）
 * @param relevantMutations そのフォルダに関係するメモ（記録した順）
 */
export const applyPendingChanges = (
  items: GetFolderCollaborationsResponse[],
  relevantMutations: PendingChange[],
): GetFolderCollaborationsResponse[] => {
  // メモが無ければ、補正は要らない
  if (relevantMutations.length === 0) return items;

  // rows に、メモを 1 件ずつ適用していく（items は、書き換えず、新しい配列を作る）
  let rows = items;
  for (const mutation of relevantMutations) {
    switch (mutation.type) {
      case "delete":
        // 削除したはずの行が、Box の古い一覧に残っていても、ここで外す
        rows = rows.filter((row) => row.id !== mutation.collaborationId);
        break;

      case "update":
        // 変更前のロールのまま返ってきた行を、変更後のロールに書き換える
        rows = rows.map((row) =>
          row.id === mutation.collaborationId
            ? { ...row, role: mutation.role }
            : row,
        );
        break;

      case "create":
        // その ID の行が、まだ一覧に無いときだけ足す（Box が追いついて、すでに出ていれば、足さない）
        if (!rows.some((row) => row.id === mutation.row.id)) {
          rows = [...rows, mutation.row];
        }
        break;
    }
  }
  return rows;
};

/**
 * フォルダの祖先の ID を返す（自分自身は含まない）。
 * 表示するフォルダに関係する、保留した変更を絞るために、selector（collaborationRowsSelector）が使う。
 * （保留した変更の設定元が、表示するフォルダ自身か、その祖先なら、関係する）
 *
 * 祖先の情報は、Box の path_collection（フォルダに入ったときに、Explorer が知らせる）から作る。
 * 領域のルートは、領域内のすべてのフォルダの祖先なので、path_collection に無くても、必ず含める。
 * （初めて画面に入った直後など、path_collection が、まだ届いていない間も、ルートの子孫には、効かせられる）
 */
export const getAncestorIds = (
  folder: { id: string; pathCollection?: { entries: { id: string }[] } },
  rootFolderId: string,
): string[] => {
  const ids = new Set<string>(
    (folder.pathCollection?.entries ?? []).map((entry) => entry.id),
  );
  ids.add(rootFolderId);
  ids.delete(folder.id);
  return [...ids];
};

/**
 * folderId のフォルダの、祖先の ID を、領域の情報から求める。
 * 表示用の一覧の selector と、一覧の取得の reducer（追いついたかの判定）で、同じ求め方を使うための関数。
 *
 * - 領域（rootFolderId）が未設定なら、祖先なし。
 * - 領域の現在のフォルダ（currentFolder）が、folderId と同じなら、その path_collection から作る。
 * - 違うとき（切り替わりの途中など）は、祖先を知らないので、領域のルートだけにする。
 */
export const resolveAncestorIds = (
  folderId: string,
  rootFolderId: string | undefined,
  currentFolder:
    | { id: string; pathCollection?: { entries: { id: string }[] } }
    | undefined,
): string[] => {
  if (!rootFolderId) return [];
  return getAncestorIds(
    currentFolder?.id === folderId ? currentFolder : { id: folderId },
    rootFolderId,
  );
};
