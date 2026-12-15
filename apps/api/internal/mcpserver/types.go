package mcpserver

// Output types are the privacy boundary: no coordinates, routes, or polylines (privacy_test.go enforces it).

type noInput struct{}

type ProfileOutput struct {
	DisplayName          *string  `json:"displayName" jsonschema:"the runner's display name"`
	Handle               *string  `json:"handle" jsonschema:"public profile handle, if claimed"`
	HomeCity             *string  `json:"homeCity" jsonschema:"home city as set by the runner"`
	Units                string   `json:"units" jsonschema:"the runner's display preference (metric or imperial); tool outputs are always metric"`
	HRMaxBpm             *int     `json:"hrMaxBpm" jsonschema:"maximum heart rate, beats per minute"`
	HRRestingBpm         *int     `json:"hrRestingBpm" jsonschema:"resting heart rate, beats per minute"`
	BirthYear            *int     `json:"birthYear"`
	AnnualDistanceGoalKm *int     `json:"annualDistanceGoalKm" jsonschema:"yearly distance goal in kilometres"`
	RunCount             int      `json:"runCount" jsonschema:"lifetime number of activities"`
	DistanceKm           float64  `json:"distanceKm" jsonschema:"lifetime distance, kilometres"`
	MovingTimeSec        int      `json:"movingTimeSec" jsonschema:"lifetime moving time, seconds (elapsed time where moving time is unknown)"`
	FirstRunDate         *string  `json:"firstRunDate" jsonschema:"date of the first activity, YYYY-MM-DD (UTC)"`
	LatestRunDate        *string  `json:"latestRunDate" jsonschema:"date of the latest activity, YYYY-MM-DD (UTC)"`
	AvgPaceSecPerKm      *float64 `json:"avgPaceSecPerKm" jsonschema:"lifetime average pace, seconds per kilometre"`
}

type ListActivitiesInput struct {
	From   string `json:"from,omitempty" jsonschema:"first day to include, YYYY-MM-DD (UTC)"`
	To     string `json:"to,omitempty" jsonschema:"last day to include, YYYY-MM-DD (UTC), inclusive"`
	Limit  int    `json:"limit,omitempty" jsonschema:"page size, default 50, max 200"`
	Offset int    `json:"offset,omitempty" jsonschema:"number of activities to skip, for paging"`
}

type ActivitySummary struct {
	ID             string   `json:"id"`
	StartedAt      string   `json:"startedAt" jsonschema:"start time, ISO 8601 in UTC (local timezone is not stored)"`
	Title          *string  `json:"title"`
	Sport          string   `json:"sport"`
	Category       *string  `json:"category" jsonschema:"run type label set by the runner, e.g. easy, tempo, long"`
	DistanceKm     float64  `json:"distanceKm"`
	MovingTimeSec  *int     `json:"movingTimeSec"`
	ElapsedTimeSec int      `json:"elapsedTimeSec"`
	PaceSecPerKm   *float64 `json:"paceSecPerKm" jsonschema:"average pace, seconds per kilometre"`
	GapSecPerKm    *float64 `json:"gapSecPerKm" jsonschema:"grade-adjusted pace, seconds per kilometre"`
	AvgHrBpm       *int     `json:"avgHrBpm"`
	MaxHrBpm       *int     `json:"maxHrBpm"`
	ElevationGainM *float64 `json:"elevationGainM"`
	CadenceSpm     *float64 `json:"cadenceSpm" jsonschema:"average cadence, steps per minute"`
	City           *string  `json:"city"`
	Country        *string  `json:"country"`
	Source         string   `json:"source" jsonschema:"where the activity came from: strava, apple_health, or manual"`
}

type ListActivitiesOutput struct {
	Activities []ActivitySummary `json:"activities"`
	Total      int               `json:"total" jsonschema:"activities matching the date range, across all pages"`
	Limit      int               `json:"limit"`
	Offset     int               `json:"offset"`
}

type GetActivityInput struct {
	ID string `json:"id" jsonschema:"activity id from list_activities"`
}

type Split struct {
	Index        int      `json:"index"`
	DistanceM    float64  `json:"distanceM"`
	DurationSec  float64  `json:"durationSec"`
	PaceSecPerKm *float64 `json:"paceSecPerKm"`
	AvgHrBpm     *float64 `json:"avgHrBpm"`
}

type RunBestEffort struct {
	DistanceM   int    `json:"distanceM"`
	Label       string `json:"label"`
	TimeSeconds int    `json:"timeSeconds" jsonschema:"fastest contiguous segment of this run covering the distance"`
}

type ActivityDetail struct {
	ActivitySummary
	ExternalID            string          `json:"externalId" jsonschema:"the source's own id for this activity"`
	Notes                 *string         `json:"notes"`
	Calories              *int            `json:"calories"`
	AvgSpeedMps           *float64        `json:"avgSpeedMps"`
	RunningPowerW         *float64        `json:"runningPowerW"`
	VerticalOscillationCm *float64        `json:"verticalOscillationCm"`
	GroundContactMs       *float64        `json:"groundContactMs"`
	StrideLengthM         *float64        `json:"strideLengthM"`
	Vo2maxMlKgMin         *float64        `json:"vo2maxMlKgMin"`
	HasStreams            bool            `json:"hasStreams" jsonschema:"whether get_activity_streams has data for this run"`
	Splits                []Split         `json:"splits"`
	BestEfforts           []RunBestEffort `json:"bestEfforts"`
}

type GetStreamsInput struct {
	ID        string `json:"id" jsonschema:"activity id from list_activities"`
	MaxPoints int    `json:"maxPoints,omitempty" jsonschema:"maximum points per series, default 300, max 2000"`
}

type StreamSeries struct {
	Name   string     `json:"name"`
	Unit   string     `json:"unit"`
	Values []*float64 `json:"values" jsonschema:"one value per timeSec entry; null where the bucket has no samples"`
}

type StreamsOutput struct {
	ActivityID string         `json:"activityId"`
	Points     int            `json:"points"`
	TimeSec    []float64      `json:"timeSec" jsonschema:"bucket midpoints, seconds since the activity started"`
	Series     []StreamSeries `json:"series"`
}

type TrainingSummaryInput struct {
	From    string `json:"from,omitempty" jsonschema:"first day to include, YYYY-MM-DD (UTC); default 365 days before to"`
	To      string `json:"to,omitempty" jsonschema:"last day to include, YYYY-MM-DD (UTC), inclusive; default today"`
	GroupBy string `json:"groupBy,omitempty" jsonschema:"bucket size: week (ISO weeks, Monday start) or month; default week"`
}

type TrainingBucket struct {
	PeriodStart     string   `json:"periodStart" jsonschema:"first day of the bucket, YYYY-MM-DD"`
	Runs            int      `json:"runs"`
	DistanceKm      float64  `json:"distanceKm"`
	MovingTimeSec   int      `json:"movingTimeSec"`
	AvgPaceSecPerKm *float64 `json:"avgPaceSecPerKm" jsonschema:"distance-weighted average pace, seconds per kilometre"`
	LongestRunKm    float64  `json:"longestRunKm"`
	ElevationGainM  float64  `json:"elevationGainM"`
}

type TrainingSummaryOutput struct {
	From    string           `json:"from"`
	To      string           `json:"to"`
	GroupBy string           `json:"groupBy"`
	Buckets []TrainingBucket `json:"buckets" jsonschema:"only buckets with at least one run"`
}

type PersonalRecord struct {
	DistanceM    int     `json:"distanceM"`
	Label        string  `json:"label"`
	TimeSeconds  int     `json:"timeSeconds"`
	PaceSecPerKm float64 `json:"paceSecPerKm"`
	AchievedAt   string  `json:"achievedAt" jsonschema:"start time of the run, ISO 8601 UTC"`
	ActivityID   string  `json:"activityId"`
}

type PersonalRecordsOutput struct {
	Records []PersonalRecord `json:"records" jsonschema:"fastest segment per standard distance, short to long"`
}

type Stamp struct {
	StampID     string  `json:"stampId"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Tier        string  `json:"tier" jsonschema:"common, rare, or mythic"`
	Category    string  `json:"category"`
	EarnedAt    string  `json:"earnedAt" jsonschema:"ISO 8601 UTC"`
	ActivityID  *string `json:"activityId" jsonschema:"the run that earned it, if any"`
}

type StampsOutput struct {
	Stamps []Stamp `json:"stamps" jsonschema:"earned stamps, newest first"`
}

type CityPlace struct {
	City          string  `json:"city"`
	Country       *string `json:"country"`
	Runs          int     `json:"runs"`
	DistanceKm    float64 `json:"distanceKm"`
	FirstRunDate  string  `json:"firstRunDate"`
	LatestRunDate string  `json:"latestRunDate"`
}

type CountryPlace struct {
	Country       string  `json:"country"`
	Cities        int     `json:"cities"`
	Runs          int     `json:"runs"`
	DistanceKm    float64 `json:"distanceKm"`
	FirstRunDate  string  `json:"firstRunDate"`
	LatestRunDate string  `json:"latestRunDate"`
}

type PlacesOutput struct {
	Cities    []CityPlace    `json:"cities" jsonschema:"most runs first"`
	Countries []CountryPlace `json:"countries" jsonschema:"most runs first"`
}
