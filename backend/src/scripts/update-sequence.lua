local currentVersion = redis.call('HGET', KEYS[1], 'version')

if (not currentVersion) then
  return { 'ROUND_NOT_FOUND' }
end

if (tonumber(currentVersion) ~= tonumber(ARGV[1])) then
  return { 'VERSION_MISMATCH', currentVersion, redis.call('HGET', KEYS[1], 'sequence') }
end

redis.call('HSET', KEYS[1],
  'sequence', ARGV[2],
  'version', ARGV[3],
  'updatedAt', ARGV[4],
  'winnerUserId', ARGV[5],
  'solvedAt', ARGV[6]
)

return { 'OK', ARGV[3], ARGV[2], ARGV[4], ARGV[5], ARGV[6] }
