# Review candidate only: no scriptlets, service activation, users, policy or device permissions.
Name:           nodevision-instrumentation-physical-candidate
Version:        0.15.0
Release:        1%{?dist}
Summary:        Nodevision protected microphone deployment candidate
License:        MIT
BuildArch:      noarch
Source0:        nodevision-instrumentation-physical-%{version}.tar.gz
Requires:       nodejs >= 18
Requires:       python3
Requires:       chromium

%description
An unactivated protected microphone candidate for independent review. The
package alone does not establish an accepted deployment or authorize devices.

%prep
%setup -q -n nodevision-instrumentation-physical-%{version}

%build

%install
install -d -m 0755 %{buildroot}/opt/nodevision-instrumentation/physical/releases/%{version}
cp -a manifest.json ApplicationSystem docs %{buildroot}/opt/nodevision-instrumentation/physical/releases/%{version}/
find %{buildroot}/opt/nodevision-instrumentation -type d -exec chmod 0755 {} +
find %{buildroot}/opt/nodevision-instrumentation -type f -exec chmod 0644 {} +

%files
%dir /opt/nodevision-instrumentation
%dir /opt/nodevision-instrumentation/physical
%dir /opt/nodevision-instrumentation/physical/releases
/opt/nodevision-instrumentation/physical/releases/%{version}
