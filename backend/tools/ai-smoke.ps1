# Backend <-> yapay zeka servisi duman testi. Kullanim: docs/ai-integration-test.md
# powershell -ExecutionPolicy Bypass -File backend\tools\ai-smoke.ps1
param(
    [string]$Api = "http://localhost:5031",
    [string]$Ai = "http://127.0.0.1:8000"
)
$ErrorActionPreference = "Stop"

function Send-Json([string]$Method, [string]$Url, $Body, [string]$Token) {
    $headers = @{}
    if ($Token) { $headers["Authorization"] = "Bearer $Token" }
    $params = @{ Uri = $Url; Method = $Method; Headers = $headers; ContentType = "application/json; charset=utf-8" }
    if ($null -ne $Body) { $params["Body"] = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 5)) }
    Invoke-RestMethod @params
}

# --- 1. Servisler ayakta mi?
try { $h = Invoke-RestMethod "$Ai/health" -TimeoutSec 5; Write-Host "Yapay zeka servisi: OK ($($h.topics) konu, model $($h.llm))" -ForegroundColor Green }
catch { Write-Host "Yapay zeka servisine ulasilamadi: $Ai (ai/README.md ile baslatin)" -ForegroundColor Red; exit 1 }
try { Invoke-RestMethod "$Api/health" -TimeoutSec 5 | Out-Null; Write-Host "Backend: OK" -ForegroundColor Green }
catch { Write-Host "Backend'e ulasilamadi: $Api (backend/README.md ile baslatin)" -ForegroundColor Red; exit 1 }

# --- 2. Demo hesaplar (sifre appsettings.Development.json -> Seed.DemoPassword)
$settings = Get-Content (Join-Path $PSScriptRoot "..\src\EsitEgitim.Api\appsettings.Development.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$pw = $settings.Seed.DemoPassword
function Get-Token([string]$Email) { (Send-Json Post "$Api/api/auth/login" @{ email = $Email; password = $pw }).accessToken }
$elif = Get-Token "elif.ogrenci@demo.local"     # Ortaokul 7
$emre = Get-Token "emre.ogrenci@demo.local"     # Lise 12
$volunteers = @((Get-Token "ayse.gonullu@demo.local"), (Get-Token "mehmet.gonullu@demo.local"))
foreach ($v in $volunteers) { Send-Json Put "$Api/api/volunteers/me/presence" @{ presence = "Available" } $v | Out-Null }

# --- 3. Sorular (ogrenci basina dakikada en fazla 3)
$cases = @(
    @{ Who = "elif"; Level = "Ortaokul"; Grade = 7;  Expected = "O7-MAT-03"; Text = "Rasyonel sayılarla toplama yaparken paydaları nasıl eşitlerim? -3/4 + 2/5 kaç eder?" },
    @{ Who = "elif"; Level = "Ortaokul"; Grade = 7;  Expected = "O7-MAT-05"; Text = "Bir işi 3 işçi 12 günde bitiriyorsa 4 işçi kaç günde bitirir?" },
    @{ Who = "elif"; Level = "Ortaokul"; Grade = 7;  Expected = "O7-MAT-06"; Text = "Bir ürünün fiyatı yüzde 20 indirimle 80 lira oldu, ilk fiyatı neydi?" },
    @{ Who = "emre"; Level = "Lise";     Grade = 12; Expected = "L12-MAT-03"; Text = "x kare artı 3x fonksiyonunun x=2 noktasındaki eğimini nasıl bulurum?" },
    @{ Who = "emre"; Level = "Lise";     Grade = 12; Expected = "L12-MAT-01"; Text = "log2 8 + log3 9 işleminin sonucu nedir, logaritma kurallarını anlamadım" },
    @{ Who = "emre"; Level = "Lise";     Grade = 12; Expected = "L11-FIZ-01"; Text = "Sürtünmesiz yüzeyde 5 kg kütleli cisme 20 N kuvvet uygulanırsa ivmesi ne olur?" }
)
$tokens = @{ elif = $elif; emre = $emre }
$rows = @()
foreach ($c in $cases) {
    # a) Yapay zeka servisine dogrudan: ne buluyor, ne kadar suruyor
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $direct = Send-Json Post "$Ai/analyze" @{ text = $c.Text; level = $c.Level; grade = $c.Grade }
    $aiMs = $sw.ElapsedMilliseconds

    # b) Backend uzerinden: ogrenci soruyu gonderir
    $sw.Restart()
    $q = Send-Json Post "$Api/api/questions" @{ text = $c.Text } $tokens[$c.Who]
    $apiMs = $sw.ElapsedMilliseconds

    $rows += [pscustomobject]@{
        Ogrenci        = $c.Who
        Beklenen       = $c.Expected
        YapayZeka      = $direct.topicCode
        Backend        = $q.topicCode
        Konu           = $q.topicName
        Zorluk         = $q.difficulty
        Guven          = $q.analysisConfidence
        Kaynak         = $direct.source
        YzMs           = $aiMs
        BackendMs      = $apiMs
        Durum          = $q.status
        BackendYzKullandi = ($q.topicCode -eq $direct.topicCode)
        Dogru          = ($q.topicCode -eq $c.Expected)
    }
    if ($q.status -in @("Offered", "Matching", "Analyzing")) {
        Send-Json Post "$Api/api/questions/$($q.id)/cancel" $null $tokens[$c.Who] | Out-Null
    }
}
foreach ($v in $volunteers) { try { Send-Json Put "$Api/api/volunteers/me/presence" @{ presence = "Offline" } $v | Out-Null } catch { } }

$rows | Format-Table -AutoSize Ogrenci, Beklenen, YapayZeka, Backend, Konu, Zorluk, Guven, Kaynak, YzMs, BackendMs, BackendYzKullandi, Dogru | Out-String -Width 300 | Write-Host
$used = @($rows | Where-Object { $_.BackendYzKullandi }).Count
$right = @($rows | Where-Object { $_.Dogru }).Count
Write-Host "Backend yapay zeka sonucunu kullandi: $used / $($rows.Count)   Dogru konu: $right / $($rows.Count)"
Write-Host "Bu ciktiyi ve backend konsolundaki 'warn' satirlarini Halil'e iletin."
