/**
 * Reductores optimistas puros para Pusio.26.
 * Actualizan `bootstrap` en <1ms al tocar cualquier botón en móvil,
 * mientras la petición HTTP + reconciliación corren en segundo plano.
 */

function normEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function chromaticTierFromPct(pct) {
  const val = Number(pct) || 0;
  if (val <= 0) return "stone";
  if (val < 25) return "green";
  if (val < 50) return "mandarin";
  if (val < 75) return "indigo";
  if (val < 100) return "gold";
  return "ruby";
}

function voteTierFromNet(netVotes) {
  const val = Number(netVotes) || 0;
  if (val <= 0) return "stone";
  if (val === 1) return "green";
  if (val === 2) return "mandarin";
  if (val === 3) return "indigo";
  if (val === 4) return "gold";
  return "ruby";
}

export function applyOptimisticVote(bootstrap, activityId, voteType) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

  const fallbackQuorum = Number(bootstrap.quorum_threshold) || 5;

  const nextActivities = bootstrap.activities.map((act) => {
    if (String(act.id) !== String(activityId)) return act;
    const prevUp = (act.votes || []).map(normEmail);
    const prevDown = (act.downvotes || []).map(normEmail);
    const hadUp = prevUp.includes(myEmail);
    const hadDown = prevDown.includes(myEmail);

    let votes = prevUp.filter((e) => e !== myEmail);
    let downvotes = prevDown.filter((e) => e !== myEmail);

    if (voteType === "up" && !hadUp) {
      votes = [...votes, myEmail].sort();
    } else if (voteType === "down" && !hadDown) {
      downvotes = [...downvotes, myEmail].sort();
    }

    const quorum = Number(act.quorum_target) || fallbackQuorum;
    const netRaw = votes.length - downvotes.length;
    const net = Math.max(0, netRaw);
    const quorum_pct = quorum > 0 ? Math.min(100, Math.round((net / quorum) * 1000) / 10) : 0;

    let decision_status = act.decision_status;
    if (downvotes.length >= 5 && decision_status !== "cancelled") {
      decision_status = "cancelled";
    } else if (decision_status === "proposed" && !act.auto_confirm_locked && netRaw >= quorum) {
      decision_status = "confirmed";
    }

    const isConfirmed = decision_status === "confirmed";
    const progress_phase = isConfirmed ? "supplies" : "votes";
    const hasSupplies = Array.isArray(act.supplies) && act.supplies.length > 0;
    const supply_coverage_pct = isConfirmed && !hasSupplies ? 100 : (act.supply_coverage_pct ?? 0);
    const chromatic_tier = isConfirmed
      ? chromaticTierFromPct(supply_coverage_pct)
      : voteTierFromNet(net);

    return {
      ...act,
      votes,
      downvotes,
      quorum_pct,
      decision_status,
      progress_phase,
      supply_coverage_pct,
      chromatic_tier
    };
  });

  return { ...bootstrap, activities: nextActivities };
}

export function applyOptimisticSupplyClaim(bootstrap, supplyId) {
  if (!bootstrap || !bootstrap.me) return bootstrap;
  if (!Array.isArray(bootstrap.supplies) && !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

  const toggleSupplyItem = (s) => {
    if (String(s.id) !== String(supplyId)) return s;
    const prev = (s.claimers || []).map(normEmail);
    const hasMe = prev.includes(myEmail);
    const claimers = hasMe
      ? prev.filter((e) => e !== myEmail)
      : [...prev, myEmail].sort();
    const target = Math.max(1, Number(s.target_qty) || 1);
    const coverage_pct = Math.min(100, Math.round((claimers.length / target) * 1000) / 10);
    const chromatic_tier = chromaticTierFromPct(coverage_pct);
    return { ...s, claimers, coverage_pct, chromatic_tier };
  };

  const nextSupplies = Array.isArray(bootstrap.supplies)
    ? bootstrap.supplies.map(toggleSupplyItem)
    : bootstrap.supplies;

  const nextActivities = Array.isArray(bootstrap.activities)
    ? bootstrap.activities.map((act) => {
        if (!Array.isArray(act.supplies) || !act.supplies.some((s) => String(s.id) === String(supplyId))) {
          return act;
        }
        const nextActSupplies = act.supplies.map(toggleSupplyItem);
        const totalSlots = nextActSupplies.reduce((acc, s) => acc + Math.max(1, Number(s.target_qty) || 1), 0);
        const coveredSlots = nextActSupplies.reduce(
          (acc, s) => acc + Math.min((s.claimers || []).length, Math.max(1, Number(s.target_qty) || 1)),
          0
        );
        const supply_coverage_pct =
          totalSlots > 0 ? Math.min(100, Math.round((coveredSlots / totalSlots) * 1000) / 10) : 0;
        const chromatic_tier =
          act.decision_status === "confirmed"
            ? chromaticTierFromPct(supply_coverage_pct)
            : act.chromatic_tier;
        return { ...act, supplies: nextActSupplies, supply_coverage_pct, chromatic_tier };
      })
    : bootstrap.activities;

  return { ...bootstrap, supplies: nextSupplies, activities: nextActivities };
}

export function applyOptimisticResponsible(bootstrap, activityId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  const myName = bootstrap.me.name || myEmail;
  if (!myEmail) return bootstrap;

  const nextActivities = bootstrap.activities.map((act) => {
    if (String(act.id) !== String(activityId)) return act;
    const isMe = normEmail(act.responsible_email) === myEmail;
    return {
      ...act,
      responsible_email: isMe ? null : myEmail,
      responsible_name: isMe ? null : myName
    };
  });

  return { ...bootstrap, activities: nextActivities };
}

export function applyOptimisticBoardGameVote(bootstrap, activityId, gameId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

  const toggleVotes = (list) =>
    list.map((bg) => {
      if (String(bg.id) !== String(gameId)) return bg;
      const prev = (bg.votes || []).map(normEmail);
      const hasMe = prev.includes(myEmail);
      const votes = hasMe ? prev.filter((e) => e !== myEmail) : [...prev, myEmail].sort();
      return { ...bg, votes };
    });

  const nextActivities = bootstrap.activities.map((act) => {
    if (String(act.id) !== String(activityId)) return act;
    let nextAct = act;
    if (Array.isArray(act.board_games)) {
      nextAct = { ...nextAct, board_games: toggleVotes(act.board_games) };
    }
    if (Array.isArray(act.metadata?.boardGames)) {
      nextAct = {
        ...nextAct,
        metadata: {
          ...act.metadata,
          boardGames: toggleVotes(act.metadata.boardGames)
        }
      };
    }
    return nextAct;
  });

  return { ...bootstrap, activities: nextActivities };
}

export function applyOptimisticBoardGameOwner(bootstrap, activityId, gameId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  const myName = bootstrap.me.name || myEmail;
  if (!myEmail) return bootstrap;

  const toggleOwnerSnake = (list) =>
    list.map((bg) => {
      if (String(bg.id) !== String(gameId)) return bg;
      const isMe = normEmail(bg.owner_email ?? bg.ownerEmail) === myEmail;
      return {
        ...bg,
        owner_email: isMe ? null : myEmail,
        owner_name: isMe ? null : myName
      };
    });

  const toggleOwnerCamel = (list) =>
    list.map((bg) => {
      if (String(bg.id) !== String(gameId)) return bg;
      const isMe = normEmail(bg.ownerEmail ?? bg.owner_email) === myEmail;
      return {
        ...bg,
        ownerEmail: isMe ? "" : myEmail,
        ownerName: isMe ? "" : myName
      };
    });

  const nextActivities = bootstrap.activities.map((act) => {
    if (String(act.id) !== String(activityId)) return act;
    let nextAct = act;
    if (Array.isArray(act.board_games)) {
      nextAct = { ...nextAct, board_games: toggleOwnerSnake(act.board_games) };
    }
    if (Array.isArray(act.metadata?.boardGames)) {
      nextAct = {
        ...nextAct,
        metadata: {
          ...act.metadata,
          boardGames: toggleOwnerCamel(act.metadata.boardGames)
        }
      };
    }
    return nextAct;
  });

  return { ...bootstrap, activities: nextActivities };
}

export function applyOptimisticCarPassenger(bootstrap, carId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.cars)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  const myName = bootstrap.me.name || myEmail;
  if (!myEmail) return bootstrap;

  const targetCar = bootstrap.cars.find((c) => String(c.id) === String(carId));
  if (!targetCar) return bootstrap;
  // No moverse si ya eres conductor de tu propio coche
  if (bootstrap.cars.some((c) => normEmail(c.driver_email) === myEmail)) return bootstrap;

  const alreadyInTarget = (targetCar.passengers || []).some((p) => normEmail(p.email) === myEmail);

  const nextCars = bootstrap.cars.map((car) => {
    const filtered = (car.passengers || []).filter((p) => normEmail(p.email) !== myEmail);
    if (String(car.id) === String(carId) && !alreadyInTarget) {
      const cap = Math.max(0, Number(car.seats) || 0);
      if (filtered.length < cap) {
        return { ...car, passengers: [...filtered, { email: myEmail, name: myName }] };
      }
    }
    return { ...car, passengers: filtered };
  });

  return { ...bootstrap, cars: nextCars };
}

export function applyOptimisticAttendance(bootstrap, attendance) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.users)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

  const nextUsers = bootstrap.users.map((u) =>
    normEmail(u.email) === myEmail ? { ...u, attendance } : u
  );
  return {
    ...bootstrap,
    me: { ...bootstrap.me, attendance },
    users: nextUsers
  };
}

export function applyOptimisticContestVote(bootstrap, submissionId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.contest_submissions)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

  const targetSub = bootstrap.contest_submissions.find((s) => String(s.id) === String(submissionId));
  if (!targetSub) return bootstrap;
  if (normEmail(targetSub.author_email || targetSub.owner_email) === myEmail) return bootstrap;

  // El backend vote_contest solo permite votar o cambiar de voto (no des-votar al re-clicar).
  const alreadyVotedTarget = (targetSub.voters || []).map(normEmail).includes(myEmail);
  if (alreadyVotedTarget) return bootstrap;

  const nextSubs = bootstrap.contest_submissions.map((sub) => {
    const filtered = (sub.voters || []).map(normEmail).filter((e) => e !== myEmail);
    const voters =
      String(sub.id) === String(submissionId)
        ? [...filtered, myEmail].sort()
        : filtered;
    return { ...sub, voters, votes_count: voters.length };
  });

  return { ...bootstrap, contest_submissions: nextSubs };
}
