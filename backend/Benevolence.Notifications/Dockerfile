FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["Benevolence.Shared/Benevolence.Shared.csproj", "Benevolence.Shared/"]
COPY ["Benevolence.Notifications/Benevolence.Notifications.csproj", "Benevolence.Notifications/"]
RUN dotnet restore "Benevolence.Notifications/Benevolence.Notifications.csproj"

COPY ["Benevolence.Shared/", "Benevolence.Shared/"]
COPY ["Benevolence.Notifications/", "Benevolence.Notifications/"]
RUN dotnet publish "Benevolence.Notifications/Benevolence.Notifications.csproj" -c Release --no-restore -o /app/publish

FROM mcr.microsoft.com/dotnet/runtime:10.0
WORKDIR /app
RUN test -f /usr/share/zoneinfo/Pacific/Chatham && test -f /usr/share/zoneinfo/America/New_York
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Benevolence.Notifications.dll"]
