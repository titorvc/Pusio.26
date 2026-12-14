/**
 * Reductores optimistas puros para Pusio.26.
 * Actualizan `bootstrap` en <1ms al tocar cualquier botón en móvil,
 * mientras la petición HTTP + reconciliación corren en segundo plano.
 */

function normEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function applyOptimisticVote(bootstrap, activityId, voteType) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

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

    return { ...act, votes, downvotes };
  });

  return { ...bootstrap, activities: nextActivities };
}

export function applyOptimisticSupplyClaim(bootstrap, supplyId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.supplies)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  if (!myEmail) return bootstrap;

  const nextSupplies = bootstrap.supplies.map((s) => {
    if (String(s.id) !== String(supplyId)) return s;
    const prev = (s.claimers || []).map(normEmail);
    const hasMe = prev.includes(myEmail);
    const claimers = hasMe
      ? prev.filter((e) => e !== myEmail)
      : [...prev, myEmail].sort();
    const target = Math.max(1, Number(s.target_qty) || 1);
    const coverage_pct = Math.min(100, Math.round((claimers.length / target) * 1000) / 10);
    return { ...s, claimers, coverage_pct };
  });

  return { ...bootstrap, supplies: nextSupplies };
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

  const nextActivities = bootstrap.activities.map((act) => {
    if (String(act.id) !== String(activityId)) return act;
    const nextGames = (act.board_games || []).map((bg) => {
      if (String(bg.id) !== String(gameId)) return bg;
      const prev = (bg.votes || []).map(normEmail);
      const hasMe = prev.includes(myEmail);
      const votes = hasMe ? prev.filter((e) => e !== myEmail) : [...prev, myEmail].sort();
      return { ...bg, votes };
    });
    return { ...act, board_games: nextGames };
  });

  return { ...bootstrap, activities: nextActivities };
}

export function applyOptimisticBoardGameOwner(bootstrap, activityId, gameId) {
  if (!bootstrap || !bootstrap.me || !Array.isArray(bootstrap.activities)) return bootstrap;
  const myEmail = normEmail(bootstrap.me.email);
  const myName = bootstrap.me.name || myEmail;
  if (!myEmail) return bootstrap;

  const nextActivities = bootstrap.activities.map((act) => {
    if (String(act.id) !== String(activityId)) return act;
    const nextGames = (act.board_games || []).map((bg) => {
      if (String(bg.id) !== String(gameId)) return bg;
      const isMe = normEmail(bg.owner_email) === myEmail;
      return {
        ...bg,
        owner_email: isMe ? null : myEmail,
        owner_name: isMe ? null : myName
      };
    });
    return { ...act, board_games: nextGames };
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
  // No moverse si ya eres el conductor de ese coche
  if (normEmail(targetCar.driver_email) === myEmail) return bootstrap;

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
  if (normEmail(targetSub.owner_email) === myEmail) return bootstrap;

  const alreadyVotedTarget = (targetSub.voters || []).map(normEmail).includes(myEmail);

  const nextSubs = bootstrap.contest_submissions.map((sub) => {
    const filtered = (sub.voters || []).map(normEmail).filter((e) => e !== myEmail);
    const voters =
      String(sub.id) === String(submissionId) && !alreadyVotedTarget
        ? [...filtered, myEmail].sort()
        : filtered;
    return { ...sub, voters, votes_count: voters.length };
  });

  return { ...bootstrap, contest_submissions: nextSubs };
}
