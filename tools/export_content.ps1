# Only game definitions. Never export player/account or transaction tables.
param([string]$Destination = (Join-Path $env:USERPROFILE 'Documents/FrontierCharts'))
$ErrorActionPreference='Stop'
$tables='LEVEL MAP MONSPAWN MAPMON MONSTER MONATTR MONITEM NPC NPCITEM PORTAL QUEST QUESTTERM QCONDITION QREWARD QUESTITEM ITEM ITEMATTR ITEMGRADE ITEMMAGIC ITEMSET STARTITEM SKILL SKILLPOINT GUILDSKILL' -split ' '
$cn=[Data.SqlClient.SqlConnection]::new('Server=.;Database=TGAME_RAGEZONE;Integrated Security=true;Application Name=FrontierChartReader')
$cn.Open()
try {
 $dir=New-Item -ItemType Directory -Path (Join-Path $Destination (Get-Date -Format yyyyMMdd-HHmmss))
 $summary=[ordered]@{}
 foreach($key in $tables){
  $cmd=$cn.CreateCommand()
  $cmd.CommandText='SELECT * FROM dbo.[T'+$key+'CHART] FOR JSON PATH, INCLUDE_NULL_VALUES'
  $r=$cmd.ExecuteReader()
  $file=Join-Path $dir.FullName ($key+'.json')
  $stream=[IO.StreamWriter]::new($file,$false,[Text.UTF8Encoding]::new($false))
  try {while($r.Read()){$stream.Write($r.GetString(0))}}finally{$stream.Dispose();$r.Close()}
  $cmd.CommandText='SELECT COUNT_BIG(*) FROM dbo.[T'+$key+'CHART]'
  $summary[$key]=$cmd.ExecuteScalar()
  if($summary[$key] -eq 0){[IO.File]::WriteAllText($file,'[]')}
  $cmd.Dispose()
 }
 [IO.File]::WriteAllText((Join-Path $dir.FullName 'counts.json'),($summary|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
 $dir.FullName
}finally{$cn.Dispose()}
