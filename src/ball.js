/** One stored row as the ball the app sends. */
export const toBall = (r) => ({
  type: 'ball', matchId: r.match_id, seq: r.seq, innings: r.innings, over: r.over, ball: r.ball, legal: !!r.legal, runs: r.runs, extras: r.extras,
  extraType: r.extra_type, total: r.total, wicket: !!r.wicket, wicketType: r.wicket_type, batter: r.batter, bowler: r.bowler, dismissed: r.dismissed,
  battingTeam: r.batting_team, target: r.target, commentary: r.commentary, ts: r.ts,
  score: { runs: r.cum_runs, wickets: r.cum_wickets, legalBalls: r.cum_legal, overs: `${Math.floor(r.cum_legal / 6)}.${r.cum_legal % 6}`,
    runRate: r.cum_legal ? Math.round((r.cum_runs / (r.cum_legal / 6)) * 100) / 100 : 0 },
});
