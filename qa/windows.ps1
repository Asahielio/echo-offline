# Run only on a clean GitHub-hosted Windows VM. No access token, user profile or private media needed.
param([Parameter(Mandatory=$true)][string]$Tag,[switch]$Candidate,[switch]$Draft)
$ErrorActionPreference='Stop'
if($Tag -notmatch '^v[0-9]+\.[0-9]+\.[0-9]+(-[a-z]+\.[0-9]+)?$'){ throw "Bad tag" }
$repo=$env:GITHUB_REPOSITORY
$commit=$env:GITHUB_SHA
$raw="https://raw.githubusercontent.com/$repo"
function Receive-File([string]$Uri,[string]$File) {
    curl.exe -q --retry 5 --retry-all-errors --connect-timeout 20 --max-time 240 -fsSL --proto '=https' --proto-redir '=https' $Uri -o $File
    if($LASTEXITCODE -ne 0){throw "Cannot download $File"}
}
$os=[System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
$arch=if($os -eq 'Arm64'){'ARM64'}elseif($os -eq 'X64'){'x64'}else{throw "Unsupported host $os"}
$exe="Echo-Windows-$arch.exe"
$version=if($Candidate){$commit}else{$Tag}
$base=if($Candidate){"$raw/$commit/downloads"}else{"https://github.com/$repo/releases/download/$Tag"}
if($Draft) {
    Write-Host "Testing $exe on $os from GitHub release draft $Tag"
    if((Get-FileHash SHA256SUMS).Hash -ne $env:MANIFEST){throw "Draft manifest mismatch"}
} else {
    Write-Host "Testing $exe on $os from $base"
    Receive-File "$base/$exe" $exe
    Receive-File "$base/SHA256SUMS" "SHA256SUMS"
    Receive-File "$raw/$version/downloads/SHA256SUMS" "expected.txt"
    if((Get-FileHash expected.txt).Hash -ne (Get-FileHash SHA256SUMS).Hash){throw 'Manifest mismatch'}
}
$sha=(Get-FileHash $exe).Hash.ToLowerInvariant()
if((Get-Content SHA256SUMS) -cnotcontains "$sha  $exe"){throw "Wrong executable hash"}
Write-Host "SHA256 OK $sha"
foreach($name in @('sample.js','desktop.cjs','extras.cjs','fixtures.py','score.py')){
    Receive-File "$raw/$commit/qa/$name" $name
}
Receive-File "https://registry.npmjs.org/playwright-core/-/playwright-core-1.56.1.tgz" "pw.tgz"
if((Get-FileHash pw.tgz -Algorithm SHA512).Hash -ne "86eb6b6b29f29f7d45f8189f99ef8fb3d56ae7d84ab940b3ec7d640ce701b3eda81a0b8a9164d4e746c15abb73df83945a6230a414d60f16913d7ac85e482f99"){throw "Unexpected Playwright archive"}
New-Item -ItemType Directory -Path node_modules/playwright-core | Out-Null
tar.exe -xzf pw.tgz -C node_modules/playwright-core --strip-components 1
if($LASTEXITCODE -ne 0){throw 'Playwright extraction failed'}
Receive-File "$raw/$commit/qa/fixtures/test-clean-48.zip" "clips.zip"
python -IB fixtures.py clips.zip voices
if($LASTEXITCODE -ne 0){throw 'Bad speech fixture'}
node --version
if($env:ECHO_ENDURANCE -eq '1'){
    if($Draft -or $Candidate -or $Tag -ne 'v2.1.0-beta.2'){throw 'Only run against the verified public release'}
    Receive-File "$raw/$commit/qa/session.js" 'session.js'
    Receive-File "$raw/$commit/qa/session.cjs" 'session.cjs'
    node session.cjs $exe
    if($LASTEXITCODE -ne 0){throw 'Two-hour session did not complete'}
    return
}
$env:ECHO_TARGET=$Tag
if($Tag -eq 'v2.1.0-beta.2') {
    Receive-File "$raw/$commit/qa/movie.js" "movie.js"
    Receive-File "$raw/$commit/qa/fixtures/echo-dialogue.mp4" "echo-dialogue.mp4"
    if((Get-FileHash echo-dialogue.mp4).Hash -ne '40f90230ab7678cc8aa6c4381b49250eaae5d3b4db61c55039578cb635948507'){throw 'Movie mismatch'}
    $env:ECHO_MOVIE='1'
    if(-not $Candidate -and -not $Draft -and $arch -eq 'x64'){$env:ECHO_SNR15='1'}
}
node desktop.cjs $exe
$flow=$LASTEXITCODE
if(Test-Path qa-output.log){
    python -IB score.py qa-output.log voices
    if($LASTEXITCODE -ne 0){throw 'Recognition benchmark failed'}
}
if($flow -ne 0){throw 'Desktop workflow failed'}
if($env:ECHO_SNR15 -eq '1'){
    python -IB score.py snr15.log voices 48 --snr15
    if($LASTEXITCODE -ne 0){throw 'Noise diagnostics failed'}
    $env:ECHO_SNR15='0'
}
if($Tag -eq 'v2.1.0-beta.2' -and -not $Candidate) {
    $prior = if($arch -eq 'ARM64') {'0da5cd2e7bdfe66e76f0a88992e64efe842dad83869c65231016c3394e334e40'} else {'9ad18e52086fd52a70279e54b7a5e7a13ff54c14322fd0fe5936c8dd32dbfd2c'}
    Receive-File "https://github.com/$repo/releases/download/v2.1.0-beta.1/$exe" "previous.exe"
    if((Get-FileHash previous.exe).Hash -ne $prior){throw 'Previous EXE mismatch'}
    Receive-File "$raw/$commit/qa/upgrade.cjs" "upgrade.cjs"
    node upgrade.cjs previous.exe $exe
    if($LASTEXITCODE -ne 0){throw 'In-place upgrade failed'}
}
if($Tag -ne 'v2.1.0-beta.1') {
    $env:ECHO_CASES='4'
    if($arch -eq 'ARM64') {
        $exe='Echo-Windows-x64.exe'
        if(-not $Draft){Receive-File "$base/$exe" $exe}
        $other=(Get-FileHash $exe).Hash.ToLowerInvariant()
        if((Get-Content SHA256SUMS) -cnotcontains "$other  $exe"){throw "x64 installer hash mismatch"}
        Write-Host "Additional x64 emulation on Windows 11 ARM"
    } else {
        $env:ECHO_BROWSER='chrome'
        Write-Host "Additional x64 Chrome test"
    }
    node desktop.cjs $exe
    if($LASTEXITCODE -ne 0){throw 'Secondary compatibility check failed'}
    python -IB score.py qa-output.log voices 4
    if($LASTEXITCODE -ne 0){throw 'Secondary speech check failed'}
}
