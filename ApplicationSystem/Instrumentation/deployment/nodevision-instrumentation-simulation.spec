# Nodevision/ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.spec
# This optional RPM installs a versioned simulation release and a user-invoked desktop entry. It runs no scriptlets, enables no service, and grants no physical-device access.
Name:           nodevision-instrumentation-simulation
Version:        0.12.0
Release:        1%{?dist}
Summary:        Nodevision simulation-only instrumentation release
License:        MIT
BuildArch:      noarch
Source0:        nodevision-instrumentation-%{version}.tar.gz
Requires:       nodejs >= 18
Requires:       python3
Requires:       chromium

%description
An optional simulation-only instrumentation release with virtual controls,
recording storage and deployment diagnostics. It does not enable a physical
device, create an account, start a service or establish a security boundary.

%prep
%setup -q -n nodevision-instrumentation-%{version}

%build

%install
install -d -m 0755 %{buildroot}/opt/nodevision-instrumentation/releases/%{version}
cp -a manifest.json ApplicationSystem docs %{buildroot}/opt/nodevision-instrumentation/releases/%{version}/
install -D -m 0644 ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.desktop %{buildroot}/usr/share/applications/nodevision-instrumentation-simulation.desktop
find %{buildroot}/opt/nodevision-instrumentation -type d -exec chmod 0755 {} +
find %{buildroot}/opt/nodevision-instrumentation -type f -exec chmod 0644 {} +

%files
%dir /opt/nodevision-instrumentation
%dir /opt/nodevision-instrumentation/releases
/opt/nodevision-instrumentation/releases/%{version}
/usr/share/applications/nodevision-instrumentation-simulation.desktop

