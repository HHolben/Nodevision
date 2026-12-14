# Review candidate only: no scriptlets, account creation, udev installation or activation.
Name:           nodevision-instrumentation-physical-native-candidate
Version:        0.15.0
Release:        1%{?dist}
Summary:        Nodevision protected native instrumentation review candidate
License:        MIT
BuildArch:      noarch
Source0:        nodevision-instrumentation-physical-native-%{version}.tar.gz
Requires:       nodejs >= 18
Requires:       python3
Requires:       chromium
Requires:       zenity
Requires:       python3-sounddevice
Requires:       portaudio
Requires:       alsa-lib
Requires:       acl

%description
An unactivated review candidate containing the protected native host and client.
It includes the protected handoff companion, native socket entry and approval
interface. It does not establish a protected desktop, an accepted deployment,
device permissions or physical acquisition readiness.

%prep
%setup -q -n nodevision-instrumentation-physical-native-%{version}

%build

%install
install -d -m 0755 %{buildroot}/opt/nodevision-instrumentation/physical/releases/%{version}
cp -a manifest.json ApplicationSystem docs scripts %{buildroot}/opt/nodevision-instrumentation/physical/releases/%{version}/
find %{buildroot}/opt/nodevision-instrumentation -type d -exec chmod 0755 {} +
find %{buildroot}/opt/nodevision-instrumentation -type f -exec chmod 0644 {} +

%files
%dir /opt/nodevision-instrumentation
%dir /opt/nodevision-instrumentation/physical
%dir /opt/nodevision-instrumentation/physical/releases
/opt/nodevision-instrumentation/physical/releases/%{version}
